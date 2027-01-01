/**
 * The parts catalogue — everything the player can bolt on, with the real
 * specifications that make each choice a trade-off rather than an upgrade.
 */

import { clamp } from './math.js';
import { COEFF } from './coefficients.js';

/**
 * Cylinder count per configuration.
 *
 * I5 is the inline five (Audi's 2.5 TFSI): one bank, a firing every 144 degrees.
 *
 * H4 and H6 are horizontally opposed ("boxer") engines: two banks lying flat, each
 * cylinder facing its twin across the crank (Subaru's EJ and FA fours, Porsche's flat
 * sixes). For everything the physics computes per bank (cam bearings, heads, exhaust
 * collectors, runner distribution) a boxer is a two-bank engine like a V; see `bankCount`.
 */
export const CYL_COUNT = { I4: 4, I5: 5, I6: 6, V6: 6, V8: 8, H4: 4, H6: 6 };

/** Selectable engine configurations. */
export const CONFIG_OPTS = ['I4', 'I5', 'I6', 'V6', 'V8', 'H4', 'H6'];

/**
 * How many cylinder banks (heads) a layout has: one for an inline, two for a V or a boxer.
 * Each bank carries its own head, its own cams and its own exhaust collector.
 *
 * @param {string} [configuration] one of `CONFIG_OPTS`
 * @returns {1|2}
 */
export function bankCount(configuration) {
  const c = String(configuration ?? 'V6');
  return c.startsWith('V') || c.startsWith('H') ? 2 : 1;
}

/**
 * Crankshaft main bearing count per configuration.
 *
 * An architectural fact, not a tuning knob: an inline carries a main between every pair
 * of cylinders plus one at each end, while a V shares a journal between opposing
 * cylinders — so an I6 runs seven mains where a V6 runs four. Published breakdowns put
 * the crankshaft group at 9-25% of friction power, rising with speed, which is why the
 * I6's balance is not a free lunch.
 */
//
// A boxer cannot share a crankpin between opposed cylinders (each piston needs its own
// throw so the pair moves in opposition), so it runs a main between each pair of throws
// like an inline: Subaru's EJ and FA fours carry five (Subaru; the FA20F's published
// bearing sheet, DSPORT/Tomei), and Porsche's water-cooled flat sixes seven, the count
// the same rule gives a six (an inference from the layout, not a sourced figure for the
// 9A1/9A2: Porsche's own parts listings count shells, not journals).
export const MAIN_BEARINGS = { I4: 5, I5: 6, I6: 7, V6: 4, V8: 5, H4: 5, H6: 7 };

/** Main bearing count treated as the calibration baseline (the stock V6). */
export const BASELINE_MAIN_BEARINGS = MAIN_BEARINGS.V6;

/**
 * Whether this architecture needs balance shafts.
 *
 * An I6 is balanced in both primary and secondary order and needs none — its genuine
 * mechanical advantage. A cross-plane V8 and a 60-degree V6 likewise, and a boxer: each
 * piston's twin moves opposite it, so its primary and secondary forces cancel and only a
 * small rocking couple is left, which no production flat four or six balances out. An
 * inline five's primary and secondary forces cancel too, leaving a rocking couple that Audi
 * carries without a balance shaft. An I4 above ~1.8 L
 * has enough secondary imbalance that manufacturers fit counter-rotating shafts; the
 * EA888.3 has two. They cost real friction — see FMEP_BALANCE_SHAFT_FRAC.
 *
 * @param {string} configuration engine layout
 * @param {number} displacementL total displacement, litres
 * @returns {boolean}
 */
export function hasBalanceShafts(configuration, displacementL) {
  return configuration === 'I4' && displacementL >= 1.8;
}

/**
 * How the cams open the valves. Each is a real architecture with real consequences:
 *
 *   ohv   one block-mounted cam, pushrods and rockers (GM's small-blocks, the modern
 *         Hemi). Few cam bearings and, on modern engines, roller lifters; the pushrods and
 *         rockers are extra moving mass every valve event.
 *   sohc  one cam per bank in the head, usually rockers or finger followers.
 *   dohc  two cams per bank, each valve worked directly or through a finger follower.
 *
 * Where they differ in the physics: friction (cam bearings, follower contact and the
 * oscillating parts, see `valvetrainFmepKpa` in friction.js) and how many valves a head
 * of that layout carries, which sets how much valve area the charge gets (engine.js).
 */
export const VALVETRAIN_OPTS = [
  { id: 'ohv', label: 'Pushrod (OHV)' },
  { id: 'sohc', label: 'SOHC' },
  { id: 'dohc', label: 'DOHC' },
];

/**
 * Cam followers. A roller rolls on the lobe; a flat tappet or bucket slides on it, in
 * mixed or boundary lubrication, which is why flat followers cost several times more
 * friction per valve (Sandoval and Heywood, SAE 2003-01-0725).
 */
export const FOLLOWER_OPTS = [
  { id: 'roller', label: 'Roller' },
  { id: 'flat', label: 'Flat tappet / bucket' },
];

/** Valves per cylinder: 2 (1 intake, 1 exhaust), 3 (2 + 1), 4 (2 + 2) or 5 (3 + 2). */
export const VALVES_PER_CYL_OPTS = [2, 3, 4, 5];

/** Intake valves in a head with `valvesPerCyl` valves per cylinder. */
export const intakeValvesFor = (valvesPerCyl) => (valvesPerCyl >= 5 ? 3 : valvesPerCyl >= 3 ? 2 : 1);

/**
 * Typical intake valve diameter as a share of the bore, for a head that does not state
 * its own. Heywood, Internal Combustion Engine Fundamentals (1988), §6.3: wedge and
 * bathtub chambers 0.43-0.46 of the bore, hemispherical 0.48-0.50, four-valve pent-roof
 * 0.35-0.37 per valve. The middle of each range; a three-valve head is taken at the
 * four-valve figure (two intakes) and a five-valve head at 0.30 per intake (three
 * intakes in the same chamber). A head with known valves should give them: a GM LS head
 * runs 0.51-0.53 of its bore on one valve, well above the typical wedge.
 */
export const TYPICAL_INTAKE_VALVE_SHARE = { 2: 0.445, 3: 0.36, 4: 0.36, 5: 0.30 };

/**
 * How much friction the engine's technology carries, as a multiple of the published
 * component model (friction.js). Friction is not set by geometry alone: ring tension,
 * coatings, oil viscosity and tolerances moved it a long way between the 1990s and the
 * 2010s, and the files Pro learned from cannot yet separate that from layout.
 *
 *   modern  1.0, the published model (Sandoval and Heywood, SAE 2003-01-0725): the level
 *           every factory preset here fits its rating at.
 *   older   the level GM's own friction model states for its 2002 Vortec and Gen III
 *           engines (OS 12212156: LM7, LR4, L31, L35), fitted to those four tables of
 *           measured friction and never to a power figure. See FRICTION_SCALE_OLDER.
 */
export const FRICTION_LEVEL_OPTS = [
  // Named for what each is, not an era: the 2005 VQ35DE Rev-Up runs the published level and
  // the same years' LS1 GM's measured one.
  { id: 'modern', label: 'Published model' },
  { id: 'older', label: 'GM measured (1.6×)' },
];

/** Selectable block and head materials. */
export const MATERIAL_OPTS = ['Cast Iron', 'Aluminum'];

/**
 * Where the injectors spray. Port is multi-point manifold injection: one injector per
 * intake runner, aimed at the valve. Direct sprays into the cylinder. Single-point
 * (throttle-body) injection is not offered: no engine here used it, and its defining
 * behaviour, uneven mixture from one cylinder to the next, needs a cylinder-by-cylinder
 * model this simulator does not have.
 */
export const INJECTION_OPTS = [
  { id: 'port', label: 'Port (multi-point)' },
  { id: 'direct', label: 'Direct' },
];

/**
 * Fuels, each carrying its real stoichiometric ratio, liquid density and lower
 * heating value.
 *
 * Fuel MASS comes from air mass and lambda; injector VOLUME from density; ENERGY from
 * LHV. E85's stoichiometric point (9.8 vs 14.7) means ~1.43x the injector flow for the
 * same lambda, and it carries ~2/3 the energy per kg — those nearly cancel, which is why
 * E85 makes similar power per unit of air while demanding a much bigger fuel system.
 * It buys big knock margin and costs fuel headroom; it is not a free upgrade.
 */
export const OCTANE_OPTS = [
  // Each fuel's RON and MON, not just the pump number. US pumps post the antiknock index,
  // (RON + MON) / 2; premium 91-93 AKI is about 95.5-97.5 RON, and ethanol-blended pump
  // gasoline runs 10-12 points of sensitivity (RON - MON). E85 is at the EN 15293
  // minimums, RON 104 / MON 88 — (R+M)/2 of 96, where true-octane tests put it (IEA-AMF:
  // 94-96). The knock model reads the OCTANE INDEX made from these two, which depends on
  // the engine (see octaneIndexK in cycle.js). `octane` is the pump figure, for labels.
  // `bonus` is the older degrees-of-margin figure, kept because the Engineer Score still
  // prices its compression headroom in it.
  { label: '91', bonus: 0, octane: 91, ron: 96, mon: 86, stoich: 14.7, density: 0.745, lhv: 44.0e6 },
  { label: '93', bonus: 3, octane: 93, ron: 98, mon: 88, stoich: 14.7, density: 0.745, lhv: 44.0e6 },
  // Unleaded race fuel at 100 AKI. Less sensitive than pump fuel, as racing blends are.
  { label: '100', bonus: 8, octane: 100, ron: 104, mon: 96, stoich: 14.6, density: 0.750, lhv: 43.5e6 },
  { label: 'E85', bonus: 14, octane: 96, ron: 104, mon: 88, stoich: 9.8, density: 0.782, lhv: 29.2e6 },
];

/**
 * Every fuel BUILD offers: the four pump fuels, then a flex-fuel tank — whatever blend of
 * pump gasoline and E85 the last fills left in it. The flex entry's figures are the
 * gasoline end; the tank's real properties come from `blendFuel` at the ethanol content
 * BUILD sets (`tankFuel` in src/sim/ecu/context.js).
 *
 * A separate list rather than a fifth OCTANE_OPTS entry: OCTANE_OPTS is the pump-fuel
 * catalogue the physics and the fingerprint are pinned to, and a flex tank is not a pump
 * fuel. `octaneIdx` indexes this list; its first four entries ARE OCTANE_OPTS.
 */
export const FUEL_CHOICES = [
  ...OCTANE_OPTS,
  { label: 'Flex', flex: true, bonus: 3, octane: 93, ron: 98, mon: 88, stoich: 14.7, density: 0.745, lhv: 44.0e6 },
  // US regular, 87 AKI, as sold (E10): about 91 RON and 83 MON, the sensitivity of the
  // premium above. What GM calibrated its Vortec and Gen III truck engines for (their stock
  // calibrations, docs/realism.md). Appended, so a saved build's index means what it did:
  // the fuel picker lists the fuels by octane (FUEL_ORDER).
  { label: '87', bonus: -3, octane: 87, ron: 91, mon: 83, stoich: 14.7, density: 0.745, lhv: 44.0e6 },
];

/** FUEL_CHOICES' indices in the order a fuel picker shows them: pump fuels by octane, then E85, then Flex. */
export const FUEL_ORDER = Object.freeze(FUEL_CHOICES.map((f, i) => i)
  .sort((a, b) => {
    const rank = (f) => (f.flex ? 1e3 : f.stoich < 12 ? 500 : f.octane);
    return rank(FUEL_CHOICES[a]) - rank(FUEL_CHOICES[b]);
  }));

/**
 * Real static flow ratings, cc/min.
 *
 * Duty cycle is computed from actual required pulse width against the time available
 * per engine cycle, not from a capacity index.
 *
 * 1050 and 1300 cc are the sizes ethanol builds actually run: E85 needs about 40% more
 * fuel by volume than gasoline for the same air (stoichiometric 9.8:1 against 14.7, and a
 * lower density), so a V6 making 400 wheel hp on E85 needs about 1000 cc at 80% duty.
 * Appended, so a saved build's injector index means what it did.
 */
/**
 * An injector by size, marked "(stock)" when it is the one the engine left the factory with:
 * every engine has its own (650 cc on the turbo BMWs, 440 on the HEMI), so the mark is not
 * part of an option's name.
 * @param {number} idx index into INJECTOR_OPTS
 * @param {number|null} [stockIdx] the engine's factory injector
 */
export function injectorLabel(idx, stockIdx = null) {
  const o = INJECTOR_OPTS[idx];
  return o ? `${o.cc}cc${idx === stockIdx ? ' (stock)' : ''}` : '';
}

export const INJECTOR_OPTS = [
  { label: '315cc', cc: 315 },
  { label: '440cc', cc: 440 },
  { label: '550cc', cc: 550 },
  { label: '650cc', cc: 650 },
  { label: '850cc', cc: 850 },
  { label: '1050cc', cc: 1050 },
  { label: '1300cc', cc: 1300 },
];

/**
 * Turbine sizing trades spool speed against top-end flow — small spins up fast but
 * chokes the exhaust side at high RPM; large is laggy but flows more up top.
 *
 * `size` is the stable id the Engineer Score matches on. `label` is display copy and
 * may be reworded freely; simulation logic must never read it.
 *
 * `effectiveAreaM2` is the flow area the housing presents to the exhaust, fitted against
 * the boosted presets — real engines with published output, where the area decides how
 * much backpressure they pay for their factory boost. It makes the sizing trade real
 * rather than a pair of multipliers: a small housing needs more pressure upstream to pass
 * the same flow, which spools it early AND costs pumping work at high flow.
 * `turbineEff` is how much of that expansion becomes shaft work; bigger wheels are more
 * efficient as well as less restrictive.
 *
 * (`spoolRange` is gone: a turbo spools on exhaust ENERGY, not engine speed, so flow area
 * produces that behaviour instead of an asserted RPM ramp.)
 */
export const TURBINE_OPTS = [
  { label: 'Small — quick spool', size: 'small', topEndMult: -0.05, effectiveAreaM2: 0.00153, turbineEff: 0.68, inertiaScale: 0.55 },
  { label: 'Medium — balanced', size: 'medium', topEndMult: 0, effectiveAreaM2: 0.00243, turbineEff: 0.72, inertiaScale: 1.0 },
  { label: 'Large — top-end', size: 'large', topEndMult: 0.05, effectiveAreaM2: 0.00360, turbineEff: 0.75, inertiaScale: 1.9 },
];

/**
 * One housing or several, as a single turbine the rest of the model can use.
 *
 * `n` small housings pass `n` times the exhaust before they start choking, which is the
 * whole reason a manufacturer fits two small turbos instead of one big one. Only the
 * flow area scales: efficiency and inertia are per-housing properties and each housing
 * still has them.
 *
 * This lives here, beside the options it scales, because EVERY consumer must agree on
 * it. When it lived only inside `presetTurbine`, the test suite validated the N54 as the
 * twin it is while the app ran it as a single housing — 9% down on power, against a
 * factory spark table generated for the pair.
 *
 * @param {object|null} base a `TURBINE_OPTS` entry
 * @param {number} count how many of them are fitted
 * @returns {object|null}
 */
export function turbineWithCount(base, count = 1) {
  if (!base || count === 1) return base;
  return { ...base, effectiveAreaM2: base.effectiveAreaM2 * count, count };
}

/**
 * The turbine a build runs: the size picked, on the turbo picked, times how many. A factory turbo
 * whose own hot side is known to be smaller than the size it is listed under carries the share
 * (`hotSideShare`); every other turbo has the size as it is.
 * @param {number} turbineIdx @param {number} compressorIdx @param {number} [count]
 */
export function turbineFitted(turbineIdx, compressorIdx, count = 1) {
  const share = COMPRESSOR_OPTS[compressorIdx]?.hotSideShare ?? 1;
  const base = TURBINE_OPTS[turbineIdx];
  return turbineWithCount(share === 1 ? base : { ...base, effectiveAreaM2: base.effectiveAreaM2 * share }, count);
}

/**
 * SEQUENTIAL TURBOS: two equal turbos that take turns (Toyota's 2JZ-GTE).
 *
 * Low down, valves shut the second turbo off and the whole engine's exhaust goes through one
 * turbine. Before the change a small bypass valve lets some exhaust through the second one, so
 * its wheel is already turning: that gas makes no boost, which is the dip a driver feels. At
 * the changeover both valves open and the two run side by side, as any twin does.
 *
 * @typedef {object} SequentialTurbos
 * @property {number} prespoolRpm where the bypass starts to open
 * @property {number} changeoverRpm where the second turbo joins; 0 runs both from idle
 */

/**
 * A pair of turbos with the sequence that brings the second one in, if the engine has one.
 * @param {object} engineConfig its `sequential` is the factory sequence
 * @param {{sequential?: SequentialTurbos}|null|undefined} cal the ECU's calibration, which sets it
 * @param {number} count how many turbos are fitted: one alone has no sequence
 * @returns {SequentialTurbos|null}
 */
export function sequenceOf(engineConfig, cal, count) {
  if (!engineConfig?.sequential || count !== 2) return null;
  const s = { ...engineConfig.sequential, ...(cal?.sequential ?? {}) };
  return s.changeoverRpm > 0 ? { prespoolRpm: Math.min(s.prespoolRpm, s.changeoverRpm), changeoverRpm: s.changeoverRpm } : null;
}

/**
 * The turbine or the compressor (both turbos counted) with the sequence it runs, so every
 * consumer that is handed it can ask what is in use at a speed. Without one, the object itself.
 * @template T
 * @param {T} pair @param {SequentialTurbos|null} sequence
 * @returns {T}
 */
export const withSequence = (pair, sequence) => (pair && sequence ? { ...pair, sequential: sequence } : pair);

/** Whether a build has a pair of turbos and the valves to run them in sequence. @param {any} build */
export const isSequential = (build) => !!build?.engineConfig?.sequential && (build.turbineCount ?? 1) === 2;

/** Turbos making boost at a speed: 1 or 2 on a sequential pair, null on any other engine.
 * @param {any} hw @param {number} rpm */
export const turbosOnline = (hw, rpm) => (hw?.sequential ? (rpm < hw.sequential.changeoverRpm ? 1 : 2) : null);

/**
 * The turbine the exhaust meets at this speed. On one turbo it is half the pair's area. While
 * the second is spun up the bypass adds area, and the first turbine keeps its share of the flow:
 * the work the rest does goes into the second shaft, not into boost. One wheel is half the mass
 * for the same exhaust to spin up, so LIVE's boost builds twice as fast.
 * @template T
 * @param {T} turbine @param {number|null} [rpm]
 * @returns {T}
 */
export function turbineInUse(turbine, rpm = null) {
  const t = /** @type {any} */ (turbine);
  if (!t?.sequential || rpm == null || turbosOnline(t, rpm) === 2) return turbine;
  const { prespoolRpm, changeoverRpm } = t.sequential;
  const bypass = COEFF.SEQ_BYPASS_AREA_SHARE * clamp((rpm - prespoolRpm) / Math.max(1, changeoverRpm - prespoolRpm), 0, 1);
  return { ...t, effectiveAreaM2: (t.effectiveAreaM2 / 2) * (1 + bypass), turbineEff: t.turbineEff / (1 + bypass), count: (t.count ?? 2) / 2 };
}

/** The compressor the air goes through at this speed: one of a sequential pair, or both.
 * @template T
 * @param {T} compressor @param {number|null} [rpm]
 * @returns {T} */
export function compressorInUse(compressor, rpm = null) {
  const c = /** @type {any} */ (compressor);
  if (!c?.sequential || rpm == null || turbosOnline(c, rpm) === 2) return compressor;
  return compressorWithCount(c, 0.5);
}

/**
 * `n` compressors of one size, side by side, as a twin-turbo engine has them: each turbo
 * carries its own compressor, and in parallel they pass `n` times the air at the same
 * pressure ratio. So every flow on the map scales — the island's centre, the surge line
 * and the choke line — while the pressure ratios and the efficiency do not. Twin turbos
 * used to double only the turbine, leaving the engine one compressor's worth of air.
 *
 * @param {object|null} base a `COMPRESSOR_OPTS` entry
 * @param {number} count how many turbos are fitted
 * @returns {object|null}
 */
export function compressorWithCount(base, count = 1) {
  if (!base || count === 1) return base;
  return {
    ...base,
    pkFlowKgS: base.pkFlowKgS * count,
    chokeFlowKgS: base.chokeFlowKgS * count,
    surgeSlope: base.surgeSlope * count,
  };
}

/**
 * The turbos on a build, both counted, with the sequence its ECU runs them in: what the app, the
 * career, the tests and the bot all solve from.
 * @param {{turbineIdx: number, compressorIdx: number, turbineCount?: number, engineConfig: object}} build
 * @param {any} [cal] its ECU calibration
 */
export function turbosFitted(build, cal = null) {
  const count = build.turbineCount ?? 1;
  const sequence = sequenceOf(build.engineConfig, cal, count);
  return {
    turbine: withSequence(turbineFitted(build.turbineIdx, build.compressorIdx, count), sequence),
    compressor: withSequence(compressorWithCount(COMPRESSOR_OPTS[build.compressorIdx], count), sequence),
  };
}

/**
 * Air a turbo engine asks its compressor for, kg/s, at `rpm` and `boostPsi` — the number
 * a turbo shop sizes a compressor by. The starting point is a full cylinder of sea-level
 * air every other revolution, scaled by the pressure ratio; `TURBO_FILL` then takes off
 * what a real engine does not get: it fills ~85 % of its cylinders at the top end, and
 * the charge reaches them warmer, so thinner, than ambient even after an intercooler.
 *
 * The fraction is set against this model's own compressor maps: a compressor asked for
 * more than its choke flow by this measure is one whose boost the pull shows falling
 * away before the rev limit, and one asked for less holds its target.
 *
 * @param {number} displacementL
 * @param {number} rpm
 * @param {number} [boostPsi]
 * @returns {number}
 */
export const TURBO_FILL = 0.7;
export const turboAirflowNeedKgS = (displacementL, rpm, boostPsi = 0) =>
  (displacementL / 1000) * (rpm / 120) * 1.184 * (1 + Math.max(0, boostPsi) / 14.7) * TURBO_FILL;

/**
 * Compressors, each carrying a MAP rather than a single efficiency number.
 *
 * A real compressor map is a field of efficiency islands bounded by a surge line on the
 * left and a choke line on the right, and where you sit on it is the whole of turbo
 * matching. Reducing it to one efficiency plus a `boostCeiling` meant a compressor was
 * only ever "good for N psi" — it could not express the two failure modes that actually
 * bound the hardware:
 *
 *   SURGE. Too little flow for the pressure ratio you are asking for. The flow detaches
 *   and reverses, and the compressor hammers. This is what an oversized turbo does at
 *   low RPM, and it is why a big turbo on a small engine is not simply "laggy".
 *   CHOKE. The inducer hits Mach 1 and no more air goes through at any shaft speed. The
 *   efficiency collapses and everything past that point is heat, not boost.
 *
 * Each entry is a parametric island: peak efficiency `etaMax` sits at corrected flow
 * `pkFlowKgS` and pressure ratio `pkPr`, and efficiency falls off elliptically away from
 * it. `surgeSlope` is the flow the surge line demands per unit of pressure ratio above
 * one; `chokeFlowKgS` is where the inducer runs out.
 *
 * `size` is the stable id the Engineer Score matches on; see {@link TURBINE_OPTS}.
 * `boostCeiling` is retained because the Engineer Score and the datalog's
 * `compressorOver` flag are written against it, but it does not limit the physics;
 * the map does.
 */
/** Inlet air density Mitsubishi's volume flows are read at: 20 °C, 101.325 kPa, kg/m³. */
const MITSUBISHI_INLET_DENSITY = 1.204;
/**
 * Factory hot sides smaller than the size they are listed under. DERIVED FROM THE RATINGS, not from
 * a turbine map (none was found). Audi rates its 2.5 TFSI at full torque from 1700 RPM and 400 hp:
 * on the whole Medium area full torque waits until 2700, and much under this the power falls short.
 * On two whole Small ones the Supra Turbo makes 7% over its rated power.
 * @type {Record<string, number>}
 */
const HOT_SIDE_SHARE = { ea855: 0.83, ct12b: 0.85 };
/** Factory turbos whose cylinders reach the turbine in two groups. */
const TWIN_SCROLL = new Set(['b58', 'mgt2259s', 'ea824', 'is20', 'is38']);

/**
 * @typedef {{label: string, size: string, id?: string, factory?: boolean, boostCeiling: number,
 *   etaMax: number, pkFlowKgS: number, pkPr: number, surgeSlope: number, chokeFlowKgS: number, scrolls?: number, hotSideShare?: number}} CompressorOpt
 */

/** @type {CompressorOpt[]} */
export const COMPRESSOR_OPTS = [
  {
    label: 'Small', size: 'small', boostCeiling: 12,
    etaMax: 0.76, pkFlowKgS: 0.11, pkPr: 1.8, surgeSlope: 0.075, chokeFlowKgS: 0.19,
  },
  {
    label: 'Medium', size: 'medium', boostCeiling: 20,
    etaMax: 0.78, pkFlowKgS: 0.18, pkPr: 2.1, surgeSlope: 0.105, chokeFlowKgS: 0.32,
  },
  {
    label: 'Large', size: 'large', boostCeiling: 30,
    etaMax: 0.80, pkFlowKgS: 0.28, pkPr: 2.4, surgeSlope: 0.150, chokeFlowKgS: 0.50,
  },
  // THE FACTORY COMPRESSORS, one per turbo engine in the catalogue.
  // The fifth figure moves the surge line left of where scaling the TD03's puts it, where the
  // maker's own rating shows the factory match running. No IS20 or IS38 map is published (IHI,
  // the turbo vendors, MyGolfMk7 and the tuning forums were searched, November 2026); scaled
  // from the TD03's by inducer area, their surge lines put VW's rated torque at the lowest rated
  // speed (the GTI's 258 lb-ft at 1500 RPM, the Golf R's 280 at 1800) in surge, and the engines
  // fell 12-14% short there. A factory match runs on the map, so each line sits 5% of flow left
  // of the point the rating needs in this model (`scripts` probe: GTI 0.0526 kg/s at a pressure
  // ratio of 2.07, Golf R 0.0660 kg/s at 2.09). A modern ported-shroud compressor surging
  // further left than a 2006 one is the expected direction. DERIVED FROM THE RATINGS, not from a
  // measured map: replace with the map when one is found.
  .../** @type {[string, string, number, number, number][]} */ ([
    ['Mitsubishi TD03-10TK3 (N54, each)', 'td03-10tk3', 1.0, 24, 1],
    ['IHI IS20 (EA888 GTI)', 'is20', (42.5 / 35.6) ** 2, 26, 0.80],
    ['IHI IS38 (EA888 Golf R)', 'is38', (45.2 / 35.6) ** 2, 28, 0.87],
    ['BMTS twin-scroll (B58)', 'b58', (50.7 / 35.6) ** 2, 28, 1],
    // The Subarus' (sellers' and teardown figures; no maker's map is published). The STI's IHI
    // VF48: a 46 mm inducer (drivenbystyle.com and ffperformance.co list 46 and 46.5 mm). The
    // 2015-on WRX's Garrett MGT2259S twin-scroll (named by motorreviewer.com): no figure for it,
    // so the GT2259's 42.8 mm inducer it is built on (turbomaster.info; a measured teardown on
    // artofdiesel.substack.com reads 42).
    ['IHI VF48 (EJ257 STI)', 'vf48', (46 / 35.6) ** 2, 24, 1],
    ['Garrett MGT2259S (FA20DIT WRX)', 'mgt2259s', (42.8 / 35.6) ** 2, 24, 1],
    // The German engines'. AMG's M177: 41.7 mm inducer on a 56 mm wheel (vrpspeed.com's factory
    // reference). The 991.2 Carrera: Porsche's 49 mm wheel (COBB's 991.2 guide) is taken as the
    // outside diameter, so its inducer is an ESTIMATE at the M177's trim. No size was found for the
    // RS 3's or the S6's: both ESTIMATED at the airflow for their rated power per unit of inducer
    // of the nearest factory match here, the Golf R's 45.2 mm for 292 hp and the M177's for 252.
    ['BorgWarner (AMG M177, each)', 'm177', (41.7 / 35.6) ** 2, 28, 1],
    ['BorgWarner (991.2 Carrera, each)', '9a2', (36.5 / 35.6) ** 2, 24, 1],
    ['BorgWarner (Audi 2.5 TFSI)', 'ea855', (52.5 / 35.6) ** 2, 28, 0.87],
    ['Twin-scroll (Audi 4.0 TFSI S6, each)', 'ea824', (38.1 / 35.6) ** 2, 24, 1],
    // The R34 Skyline GT-R's pair of ceramic T28-type Garretts: about 39.6 mm of inducer
    // (gtrusablog.com, 'Nissan GT-R turbos'). The Supra Turbo's pair: 37 mm in, 62 mm out, measured
    // on the Japanese CT20 (mkivsupra.net); the US CT12B's own size was not found, so the same is
    // used, an ESTIMATE.
    ['Garrett T28 type (RB26DETT, each)', 'rb26', (39.6 / 35.6) ** 2, 24, 1],
    ['Toyota CT12B (2JZ-GTE, each)', 'ct12b', (37 / 35.6) ** 2, 24, 1],
  ]).map(([label, id, area, ceiling, surgeScale]) => {
    // Cylinders kept in two groups up to the wheel, so their exhaust pulses do not run into each
    // other (turbo.js pulseManifoldKpa): a twin-scroll housing on BMW's B58, Subaru's FA20DIT and
    // Audi's 4.0 TFSI. VW's EA888 has a single-scroll turbo, but the manifold cast into its head
    // keeps cylinders 1 and 4 apart from 2 and 3 as far as the flange, "four in two in one"
    // (Audi SSP 606).
    const scrolls = TWIN_SCROLL.has(id) ? 2 : 1;
    const surgeKgS = 0.034 * area * MITSUBISHI_INLET_DENSITY * surgeScale;
    const chokeKgS = 0.13 * area * MITSUBISHI_INLET_DENSITY;
    return {
      label, size: 'small', id, factory: true, boostCeiling: ceiling,
      etaMax: 0.76, pkFlowKgS: chokeKgS * 0.57, pkPr: 2.0, surgeSlope: surgeKgS, chokeFlowKgS: chokeKgS, ...(scrolls > 1 ? { scrolls } : {}),
      ...(HOT_SIDE_SHARE[id] ? { hotSideShare: HOT_SIDE_SHARE[id] } : {}),
    };
  }),
];

/** The index of a factory compressor in COMPRESSOR_OPTS, by its id. @param {string} id */
export const factoryCompressorIdx = (id) => COMPRESSOR_OPTS.findIndex((c) => c.id === id);

/**
 * Superchargers, from their makers' published figures (see src/sim/blower.js for the
 * physics). `dispL` is litres per rotor revolution; `maxRpm` the rated rotor speed;
 * `etaPeak` the best adiabatic efficiency and `prBest` the pressure ratio it is found at;
 * `leak` the internal leakage coefficient behind volumetric efficiency; `dragWAtMax`
 * bearing, seal and gear drag at rated speed. A centrifugal carries a compressor map in
 * the shape turbo compressors use, its internal step-up and its impeller tip diameter.
 *
 *   Eaton M90 (Roots): 90 in³ (1.47 L) per revolution, 14,000 rpm. A Roots blower does
 *     not compress internally, so it runs near 50-55% adiabatic efficiency.
 *   Eaton TVS R1900: 1.9 L per revolution, 18,000 rpm, pressure ratios to ~1.8, up to
 *     75% efficiency (Eaton).
 *   Whipple W175AX 2.9 L (twin-screw): 2.9 L per revolution, 18,000 rpm, peak adiabatic
 *     efficiency 78% and volumetric 99% (Whipple), built-in pressure ratio 1.36.
 *   ProCharger P-1SC-1 (centrifugal): 4.10:1 internal step-up, 65,000 rpm impeller, 32 psi
 *     and 1,200 cfm maximum (ProCharger). Its peak efficiency is not published; 76% sits
 *     inside the 60-80% range quoted for centrifugal superchargers, and the tip diameter is
 *     fitted so that 65,000 rpm at that efficiency makes about 30 psi.
 *
 * `whineOrder` is what the ear hears: lobes (or impeller blades, splitters included) passing
 * the outlet per revolution, so the whine's pitch is rotor speed times it — the M90's three
 * lobes, the TVS's four, a screw's four-lobe male rotor, and about twelve impeller blades.
 */
export const BLOWER_OPTS = [
  {
    id: 'm90', label: 'Eaton M90', type: 'roots', dispL: 1.47, maxRpm: 14000,
    etaPeak: 0.55, prBest: 1.4, leak: 0.08, dragWAtMax: 1200, defaultRatio: 1.7, whineOrder: 3,
  },
  {
    id: 'tvs1900', label: 'Eaton TVS R1900', type: 'roots', dispL: 1.9, maxRpm: 18000,
    etaPeak: 0.75, prBest: 1.6, leak: 0.05, dragWAtMax: 1500, defaultRatio: 1.45, whineOrder: 4,
  },
  {
    id: 'whipple29', label: 'Whipple 2.9 L', type: 'twinscrew', dispL: 2.9, maxRpm: 18000,
    etaPeak: 0.78, prBest: 1.45, leak: 0.03, dragWAtMax: 1800, defaultRatio: 1.1, whineOrder: 4,
  },
  {
    id: 'p1sc1', label: 'ProCharger P-1SC-1', type: 'centrifugal', stepUp: 4.10,
    maxImpellerRpm: 65000, tipDiaM: 0.121, boostCeiling: 32, dragWAtMax: 1500, defaultRatio: 1.4, whineOrder: 12,
    etaMax: 0.76, pkFlowKgS: 0.45, pkPr: 2.2, surgeSlope: 0.17, chokeFlowKgS: 0.67,
  },
];

/**
 * Exhaust diameter: the pipe's pressure drop goes as the square of the gas speed through it
 * (breathing.js `exhaustSystemDropKpa`), so an undersized pipe holds back-pressure on the
 * cylinders at high flow and a bigger one stops paying once its drop is small. The waves
 * that scavenge are in the primaries (headers), not after the collector, so no low-RPM
 * penalty is charged for an oversized pipe.
 *
 * Must span everything {@link idealExhaustDiameter} can return (2.0"-5.0") in steps small
 * enough that some option always lands inside the Engineer Score's 0.3" tolerance, or
 * builds at the extremes carry a penalty no purchasable part can clear. Half-inch steps
 * put the worst-case gap at 0.25".
 */
/** The pipe a build has when it says none: a 3.0 in cat-back, as most of the factory engines. */
export const STOCK_EXHAUST_DIA_IN = 3.0;

export const EXHAUST_DIA_OPTS = [
  { label: '2.0"', dia: 2.0 },
  { label: '2.5"', dia: 2.5 },
  { label: '3.0"', dia: 3.0 },
  { label: '3.5"', dia: 3.5 },
  { label: '4.0"', dia: 4.0 },
  { label: '4.5"', dia: 4.5 },
  { label: '5.0"', dia: 5.0 },
];

/** Largest exhaust diameter the player can actually buy, inches. */
export const MAX_EXHAUST_DIA = EXHAUST_DIA_OPTS[EXHAUST_DIA_OPTS.length - 1].dia;

/**
 * Ideal total exhaust diameter for a given build, inches.
 *
 * Real exhaust sizing follows POWER, not displacement alone — the long-standing shop
 * rule is about one inch of total pipe diameter per 100 crank horsepower. Boost
 * roughly scales power with pressure ratio, so a boosted build genuinely needs more
 * pipe than the same engine naturally aspirated.
 *
 * This is the on-screen target and the Engineer Score's. The physics does not read it:
 * the airflow model prices whatever pipe is fitted by its own pressure drop at the flow
 * the engine makes, which is why the score only marks a pipe smaller than this.
 *
 * @param {number} displacementL engine displacement, litres
 * @param {number} [peakBoostPsi] peak boost target, psi
 * @returns {number} ideal diameter in inches
 */
export function idealExhaustDiameter(displacementL, peakBoostPsi = 0) {
  const naCrankHp = displacementL * 82;
  const estCrankHp = naCrankHp * (1 + Math.max(0, peakBoostPsi) / 14.7);
  return clamp(estCrankHp / 100, 2.0, 5.0);
}

/** Display copy for each bolt-on. */
export const MOD_INFO = {
  intake: { label: 'Cold Air Intake', blurb: 'Mostly a top-end gain — but the larger MAF housing needs a rescale or it will run lean.' },
  exhaust: { label: 'Cat-Back Exhaust', blurb: 'Frees up mid-to-high RPM flow; modest gain, good sound.' },
  headers: { label: 'Long-Tube Headers', blurb: 'The biggest single N/A bolt-on gain, spread across the mid-to-upper range.' },
};

/**
 * Factory valve springs with a published load, by preset: pounds on the seat, and at
 * `travelMm` of lift. The middle of the maker's range where it gives one. An engine that is
 * not here has no published figure we could find, and BUILD marks its pounds as an estimate.
 * @type {Record<string, {seatLb: number, openLb: number, travelMm: number}>}
 */
export const FACTORY_SPRINGS = {
  // 166-188 N at 37.0 mm, 502-566 N at 26.8 mm (service figures quoted on maxima.org, 'VQ35HR
  // Valvespring Spec?'). The Rev-Up's spring has the same 43.85 mm free length, but no load of
  // its own was found, so it is not listed.
  vq35hr: { seatLb: 39.8, openLb: 120, travelMm: 10.2 },
  // 22.1 kgf at 32.1 mm, 60.8 kgf at 21.37 mm (Tomei's FA20 teardown, dsportmag.com).
  fa20d: { seatLb: 48.7, openLb: 134, travelMm: 10.73 },
  // 182-210 N at 33.0 mm, 552-610 N at 22.0 mm, the six-speed car's (comeanddriveit.com).
  fa20dit: { seatLb: 44.1, openLb: 130.6, travelMm: 11 },
  // 204.6-235.4 N at 36.0 mm, 363.5-401.7 N at 26.7 mm: the 8.2:1 dual-AVCS engine
  // (ProDemand's specifications for the 2010 STI).
  ej257: { seatLb: 49.5, openLb: 86, travelMm: 9.3 },
  // 186-206 N at 34.5 mm, 41.70 mm free (Toyota's 1997 Supra repair manual, RM502U): 27.2 N/mm, so
  // 424 N at the exhaust's 8.4 mm of lift. The open load is worked out, not printed.
  '2jz-gte': { seatLb: 44.1, openLb: 95.4, travelMm: 8.4 },
};
