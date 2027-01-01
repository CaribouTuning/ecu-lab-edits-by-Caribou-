/**
 * Scoring — graded once per pull.
 *
 * Three separate numbers, deliberately measuring different things:
 *   - Tuning Score    how clean the calibration is (fewer/less severe events = higher)
 *   - Engineer Score  how coherent the BUILD hardware choices are with each other
 *   - Pull Score      the uncapped competitive number, which rewards actual output
 *
 * Tuning and Engineer are 0–100 cleanliness grades, easy to read at a glance. Pull
 * Score turns those grades into a points total that rewards making real power, not
 * just staying clean at idle. A big, dirty pull can still out-score a small, spotless
 * one — the same tension a real tuner balances between safety margin and output.
 */

import { KNOCK_SAFETY_DEG } from './advisors.js';
import { COEFF } from './coefficients.js';
import { DEFAULT_REDLINE_RPM } from './engine.js';
import { OCTANE_OPTS, TURBINE_OPTS, turboAirflowNeedKgS } from './hardware.js';
import { clamp } from './math.js';

/**
 * The largest octane bonus any fuel on the shelf carries.
 *
 * Read off `OCTANE_OPTS` rather than written down, because its only use is deciding
 * whether a build has any octane LEFT to buy — and a hard-coded 14 would quietly start
 * lying the day a fuel above E85 is added.
 */
const MAX_OCTANE_BONUS = Math.max(...OCTANE_OPTS.map((f) => f.bonus));

/**
 * The known hardware-consequence types (`cam`, `float`, `bearing`, `pressure`) — the
 * only event types that do NOT move the Tuning Score. The cam event's own advice text
 * reads "This is a hardware trade-off, not a tuning fault — you cannot calibrate it
 * away", and deducting for it made a perfectly calibrated engine unable to score 100
 * for reasons no table edit could address. Hardware coherence is what the Engineer
 * Score is for.
 *
 * `pressure` belongs here for the same reason, and the reason is worth stating because
 * it is the one entry that looks arguable: spark timing does move peak cylinder
 * pressure, so part of it IS tunable. But a build stacking high static compression on
 * high boost is over the mechanical limit at MBT and cannot table-edit its way back
 * under — only compression, boost or stronger parts get it there, all three of which
 * are BUILD decisions. Charging the Tuning Score for it would deduct from a flawless
 * calibration for a choice the calibration did not make. The cost that rule does carry
 * is real and lands elsewhere: piston and bearing life, in `simulateSweep`'s wear.
 *
 * Kept as an explicit list (rather than a CALIBRATION_EVENT_TYPES allowlist inverted
 * at read time) so a brand-new event type that nobody has classified yet defaults to
 * deducting from the Tuning Score, not to a free pass.
 */
const HARDWARE_EVENT_TYPES = new Set(['cam', 'float', 'bearing', 'pressure']);

/**
 * Points a calibration loses for each cell TUNE flags past the knock limit that the pull
 * did not itself run, and the most it can lose that way. A pull only exercises the tables
 * along its own load, so without this a tune with knocking cells at part throttle could be
 * graded "Dialed In" by one screen while another says it is past the limit.
 */
const UNRUN_KNOCK_CELL_POINTS = 2;
const UNRUN_KNOCK_CELL_CAP = 12;

/**
 * Points for spark left on the table: a safe tune is not a finished one. Without it a
 * calibration 10 degrees short of what the engine would take scored 100, "Dialed In". The
 * first degrees are free, being the margin a careful tuner keeps on purpose (TUNE's own
 * threshold for offering more, advisors.js UNDER_ADVANCED_DEG).
 */
const IDLE_SPARK_FREE_DEG = 3;
const IDLE_SPARK_POINTS_PER_DEG = 1.5;
const IDLE_SPARK_CAP = 15;
/** The most a pull that ran lean on boost can score, and how lean counts, AFR past the free band. */
const LEAN_BOOST_SCORE_CAP = 70;
const LEAN_BOOST_SEEN_AFR = 0.1;
/** The same with no boost: the most a pull can score past the damage model's own lean line. */
const LEAN_NA_SCORE_CAP = 55;
/** Misfires as an average over the pull, percent: what costs only its own log entry, and the cap past it. */
const MISFIRE_FREE_PCT = 5;
const MISFIRE_SCORE_CAP = 55;
/**
 * The most a pull can score with knock nothing retarded (knock control off, or its threshold set
 * too high to hear it): the cap where it starts to matter, what each further degree past the
 * limit takes off, and how little is worth a word. The same spark with knock control on is
 * marked down a degree at a time and does a few percent of the damage, so silencing the knock
 * can never be the better score.
 */
const UNHEARD_KNOCK_SCORE_CAP = 55;
const UNHEARD_KNOCK_POINTS_PER_DEG = 5;
const UNHEARD_KNOCK_SEEN_DEG = 1;
/**
 * Points for power given away in the AFR target itself, on engines with no boost: how far the
 * target may sit from best power for nothing, then points per AFR and the most it can cost.
 * A boosted engine runs rich on purpose, to keep the exhaust and the pistons cool, and its lean
 * side is judged below. What the engine was ASKED for is judged: missing it has its own entries.
 */
const TARGET_FREE_AFR = 0.7;
const TARGET_POINTS_PER_AFR = 10;
const TARGET_CAP = 15;
const NO_BOOST_PSI = 1;
/** A pull at or above this load is the one power is judged on, kPa; short of it, the points that reach it. */
const POWER_PULL_KPA = 95;

/**
 * Average degrees a pull ran short, at full load, of the least of best-power timing and the
 * knock limit less its margin: every point of a full-throttle pull, and on a lighter one those
 * where the manifold reached full load all the same (90% throttle once scored 100 with 15 taken
 * out). A light pull that is only full at its lowest speeds is not judged on them.
 * @param {{loadKpa?: number, points?: {timing: number, map?: number, threshold?: number, mbtIdeal?: number, nitrousLbMin?: number}[]}} result
 */
export function sparkLeftDeg(result) {
  const all = result.points ?? [];
  const held = (result.loadKpa ?? 0) >= POWER_PULL_KPA ? all : all.filter((p) => (p.map ?? 0) >= POWER_PULL_KPA);
  if (held.length * 2 < all.length) return 0;
  const pts = held.filter((p) => Number.isFinite(p.threshold) && Number.isFinite(p.mbtIdeal) && !((p.nitrousLbMin ?? 0) > 0));
  if (!pts.length) return 0;
  return pts.reduce((sum, p) => sum + Math.max(0, Math.min(/** @type {number} */ (p.threshold) - KNOCK_SAFETY_DEG, /** @type {number} */ (p.mbtIdeal)) - p.timing), 0) / pts.length;
}

/**
 * How far a full-throttle pull's AFR target sat from best power with no boost, on average over
 * the pull, whichever way each point missed (lean low down once hid rich at the top): positive
 * where most of it is lean, negative rich, on gasoline's scale. Zero with nothing to judge.
 * @param {{loadKpa?: number, points?: any[]}} result
 */
export function targetOffAfr(result) {
  if ((result.loadKpa ?? 0) < POWER_PULL_KPA) return 0;
  const pts = (result.points ?? []).filter((p) => Number.isFinite(p.afrCommanded) && Number.isFinite(p.bestAfr) && !((p.nitrousLbMin ?? 0) > 0));
  if (!pts.length || pts.some((p) => (p.boostPsi ?? 0) > NO_BOOST_PSI)) return 0;
  const offs = pts.map((p) => p.afrCommanded - p.bestAfr);
  const size = offs.reduce((sum, d) => sum + Math.abs(d), 0) / pts.length;
  return offs.reduce((sum, d) => sum + d, 0) < 0 ? -size : size;
}

/**
 * Grades how clean a calibration is, from the pull's event log.
 *
 * @param {{events: {type?: string, impact?: number, msg: string, note?: boolean}[], loadKpa?: number, points?: any[]}} result a completed sweep
 * @param {{ri: number, ci: number}[]} [unrunKnockCells] cells the advisor says are past the
 *   knock limit and this pull did not run, so its log cannot have shown them
 * @returns {{score: number, label: string, deductions: string[], advisories: string[]}}
 */
export function computeTuningScore(result, unrunKnockCells = []) {
  let score = 100;
  const deductions = [];
  const advisories = [];
  if (unrunKnockCells.length) {
    const d = Math.min(UNRUN_KNOCK_CELL_CAP, UNRUN_KNOCK_CELL_POINTS * unrunKnockCells.length);
    score -= d;
    deductions.push(`-${d}  TUNE flags ${unrunKnockCells.length} spark cell${unrunKnockCells.length === 1 ? '' : 's'} past the knock limit that this pull did not run. Pull at those loads to see it, then pull the timing back.`);
  }
  // Not while something is wrong: a knock or a lean is answered first, and its fix takes spark out.
  // Nor on a dead sensor: limp mode runs other cells than full throttle asks for, so the pull says
  // nothing about the tune.
  const dead = result.events.some((e) => e.type === 'sensor');
  const left = result.events.some((e) => !HARDWARE_EVENT_TYPES.has(e.type ?? '') && !e.note) || dead ? 0 : sparkLeftDeg(result);
  const idle = Math.round(clamp((left - IDLE_SPARK_FREE_DEG) * IDLE_SPARK_POINTS_PER_DEG, 0, IDLE_SPARK_CAP));
  if (idle > 0) {
    score -= idle;
    deductions.push(`-${idle}  Safe, with power left in it: the spark averages ${left.toFixed(0)}° less than the engine would take on this fuel. TUNE → SPARK marks where there is room; add a degree or two at a time and pull again.`);
  }
  const off = dead ? 0 : targetOffAfr(result);
  const mix = Math.round(clamp((Math.abs(off) - TARGET_FREE_AFR) * TARGET_POINTS_PER_AFR, 0, TARGET_CAP));
  if (mix > 0) {
    score -= mix;
    deductions.push(`-${mix}  The full-throttle AFR target averages ${Math.abs(off).toFixed(1)} ${off > 0 ? 'leaner' : 'richer'} than best power: ${off > 0 ? 'the engine runs hotter there and makes no more for it' : 'the extra fuel cools it but costs power'}. On TUNE → FUEL, bring the full-load rows toward the best-power figure.`);
  }
  result.events.forEach((e) => {
    // A note (the engine computer's own torque limit, say) tells the player something about the
    // tune without anything being wrong: shown with the advisories, never deducted.
    if (HARDWARE_EVENT_TYPES.has(e.type) || e.note) {
      advisories.push(e.msg);
      return;
    }
    const d = e.impact ?? 5;
    score -= d;
    deductions.push(`-${d}  ${e.msg}`);
  });
  // Lean on boost is never a good tune, whatever made it lean (a mis-scaled MAF costs its own
  // entry only a few points, and the engine makes more power for it).
  const lean = (result.points ?? []).filter((p) => p.leanBoostBy > LEAN_BOOST_SEEN_AFR && !((p.nitrousLbMin ?? 0) > 0));
  if (lean.length && score > LEAN_BOOST_SCORE_CAP) {
    const worst = lean.reduce((a, b) => (b.leanBoostBy > a.leanBoostBy ? b : a));
    deductions.push(`-${Math.round(score - LEAN_BOOST_SCORE_CAP)}  Lean on boost: ${worst.afr.toFixed(1)}:1 at ${worst.boostPsi} psi near ${worst.rpm} RPM. It may make a little more power there, and it is how pistons and valves are burnt. Fix the fuel before another pull.`);
    score = LEAN_BOOST_SCORE_CAP;
  }
  // Nor is it without boost, past the line the damage model melts pistons from: injectors at
  // their limit, or an air meter set wrong, once graded "Dialed In" at 16:1.
  const leanNa = (result.points ?? []).filter((p) => p.leanRisk && !(p.leanBoostBy > 0) && !((p.nitrousLbMin ?? 0) > 0) && !((p.cutPct ?? 0) > 0));
  if (leanNa.length > 1 && score > LEAN_NA_SCORE_CAP) {
    const worst = leanNa.reduce((a, b) => (b.afr > a.afr ? b : a));
    deductions.push(`-${Math.round(score - LEAN_NA_SCORE_CAP)}  Lean at full load: ${worst.afr.toFixed(1)}:1 near ${worst.rpm} RPM. That is hot enough to melt pistons. Fix the fuel before another pull.`);
    score = LEAN_NA_SCORE_CAP;
  }
  // Boost the ECU took out because it saw lean hides the lean from the check above.
  if (score > LEAN_BOOST_SCORE_CAP && (result.points ?? []).some((p) => p.leanTripLambda > 0 && (p.protect ?? []).includes('lean'))) {
    deductions.push(`-${Math.round(score - LEAN_BOOST_SCORE_CAP)}  Lean protection stepped in: the engine ran lean enough for the ECU to cut it back. What is left is the protection's tune, not yours.`);
    score = LEAN_BOOST_SCORE_CAP;
  }
  const loud = (result.points ?? []).reduce((a, p) => ((p.knockUnheard ?? 0) > (a?.knockUnheard ?? 0) ? p : a), null);
  if (loud && loud.knockUnheard > UNHEARD_KNOCK_SEEN_DEG) {
    const cap = Math.max(0, Math.round(UNHEARD_KNOCK_SCORE_CAP - UNHEARD_KNOCK_POINTS_PER_DEG * (loud.knockUnheard - UNHEARD_KNOCK_SEEN_DEG)));
    if (score > cap) {
      deductions.push(`-${Math.round(score - cap)}  The engine knocked and nothing pulled the timing: up to ${loud.knockUnheard.toFixed(1)}° past the limit near ${loud.rpm} RPM. That is how pistons are broken, whatever power it made. Take the spark out before another pull.`);
      score = cap;
    }
  }
  // An engine that is not firing is not tuned, however clean the rest of its log is.
  const all = result.points ?? [];
  const missPct = all.length ? all.reduce((sum, p) => sum + (p.misfire ?? 0), 0) / all.length : 0;
  const missCap = missPct > MISFIRE_FREE_PCT ? Math.max(0, Math.round(MISFIRE_SCORE_CAP - (missPct - MISFIRE_FREE_PCT))) : 100;
  if (score > missCap) {
    deductions.push(`-${Math.round(score - missCap)}  The engine misfired on ${missPct.toFixed(0)}% of its cycles over the pull. Fix the misfire before judging anything else.`);
    score = missCap;
  }
  score = clamp(Math.round(score), 0, 100);
  const label = score >= 90 ? 'Dialed In'
    : score >= 75 ? 'Solid'
    : score >= 55 ? 'Rough Edges'
    : score >= 30 ? 'Risky' : 'Dangerous';
  return { score, label, deductions, advisories };
}

/**
 * Whole points to deduct for static compression past a headroom, or 0.
 *
 * Shared by the boosted and naturally-aspirated branches of `computeEngineerScore`, so
 * the two stay one rule with two ceilings rather than two rules that drift apart.
 *
 * @param {number} compression static compression ratio
 * @param {number} headroom the most this build supports
 * @returns {number} deduction, whole points
 */
function compressionDeduction(compression, headroom) {
  const over = compression - headroom;
  if (over <= 0) return 0;
  // No input currently reachable from the UI rounds a positive `over` down to zero:
  // across the full reachable space (the 8.5-13.0 slider in its 0.1 steps, crossed with
  // every OCTANE_OPTS bonus and intercooler on/off, plus every preset compression) no
  // combination lands `over > 0` with a zero deduction. The callers' `d > 0` check is
  // a backstop against a finer slider step or a new fuel option someday producing a
  // build that clears the headroom by a sliver too small to round to a whole point, so
  // it is what keeps a `-0 ...` entry from ever reaching the deduction list. It is not
  // what keeps the 11.5:1/93-octane/intercooler boundary build clean — that build
  // computes `over` as -1.776e-15 and is rejected by the check above.
  return Math.round(Math.min(
    over * COEFF.COMPRESSION_PENALTY_PER_POINT, COEFF.COMPRESSION_PENALTY_CAP,
  ));
}

/**
 * Grades how coherent the hardware choices are with each other, independent of how
 * well the engine is tuned.
 *
 * `fuel` and `mods` are required rather than optional. Defaulting them would silently
 * assume 91 octane and no intercooler at any call site that forgot to pass them — the
 * harshest possible headroom, and a wrong answer that looks entirely plausible on
 * screen. `peakBoostPsi` is required for the same reason, but in the opposite
 * direction: defaulting it to 0 would silently skip the static-compression-under-boost
 * rule at any call site that forgot to pass it, rather than over-penalise.
 *
 * The JSDoc below is what makes `tsc --checkJs` catch an omission — but only for the
 * typechecked callers, i.e. the test suite. `src/ui` is excluded from `tsconfig.json`
 * (see its `include`), so the two UI call sites — the ones where an omission would
 * actually reach a player — are invisible to the typechecker. There, the failure mode
 * is a runtime `TypeError` inside a render-path memo instead.
 *
 * @param {object} input
 * @param {import('./engine.js').EngineConfig} input.engineConfig
 * @param {boolean} input.turboOn
 * @param {boolean} [input.supercharged] a supercharger makes the boost instead of a turbo
 * @param {number} input.peakBoostPsi peak boost across the curve, psi. Gates the
 *   static-compression-under-boost rule so it never fires on a boosted build making no
 *   boost — see COEFF.COMPRESSION_BOOST_BASE for why the headroom itself does not also
 *   scale with this value
 * @param {{size: string, effectiveAreaM2?: number}} input.turbine the fitted turbine, already
 *   scaled for a twin setup (`turbineWithCount`)
 * @param {{size: string, boostCeiling: number, chokeFlowKgS?: number}} input.compressor
 *   the fitted compressor, already scaled for a twin setup (`compressorWithCount`)
 * @param {number} input.exhaustDiaError inches the fitted pipe differs from ideal
 * @param {number|null} [input.exhaustPowerCost] share of full power the fitted pipe costs
 *   (airflow.js exhaustPowerCost); graded on this when given
 * @param {number} input.dutyPreview injector duty at current demand, percent
 * @param {number} input.displacementL
 * @param {{label: string, bonus: number}} input.fuel the octane option fitted
 * @param {{intercooler: boolean|number}} input.mods bolt-ons fitted
 * @returns {{score: number, label: string, deductions: string[]}}
 */
export function computeEngineerScore({
  engineConfig, turboOn, peakBoostPsi, turbine, compressor, exhaustDiaError, exhaustPowerCost = null, dutyPreview,
  displacementL, fuel, mods, supercharged = false,
}) {
  let score = 100;
  const deductions = [];
  // Compression against boost is the same question whatever makes the boost: a
  // supercharged engine is judged by the boosted rule, and only the turbo-sizing rules
  // below stay the turbo's.
  if ((turboOn || supercharged) && peakBoostPsi > 0) {
    // Gated on actually making boost, not just having the hardware fitted: a turbo kit
    // with the boost curve zeroed out (reachable from the UI's "ZERO" button) has no
    // boosted cylinder pressure for static compression to fight, and `chargeTempK`
    // returns ambient unconditionally at `boostPsi <= 0` regardless of whether an
    // intercooler is fitted — so there is no charge cooling to credit either. This gate
    // only says this rule has nothing to judge at zero boost; it does not reclassify
    // the build as naturally aspirated, and the other turbo-specific rules below (the
    // heat-load rule's `compressor.boostCeiling > 20` half, and both turbo-sizing
    // rules) still fire on it.
    //
    // Static compression is not dangerous on its own. What decides whether it survives
    // boost is how much knock margin the rest of the build brings, and octane, charge
    // cooling and boost level are the levers the player actually has — so the ceiling
    // moves with them instead of sitting at one number for every build.
    //
    // The physics already charges for compression separately: it shortens the clearance
    // volume the cycle integrates over, which raises peak pressure and shortens the
    // ignition delay of the end gas, so the tune goes knock-limited and the Tuning Score
    // deducts for the events that follow. This rule is deliberately gentle so the same
    // decision is not billed twice at full price.
    //
    // And it moves with how much boost, not merely whether there is any. Boost level is
    // the largest single determinant of whether high compression survives, so 5 psi and
    // 25 psi must not be graded alike. Boost only costs headroom above the level the base
    // was fitted at, so a factory-level build pays nothing for it while a 25 psi build on
    // the same short block is charged.
    const portInjected = engineConfig.injection !== 'direct';
    const headroom = COEFF.COMPRESSION_BOOST_BASE
      - (portInjected ? COEFF.COMPRESSION_DI_STEP : 0)
      + fuel.bonus * COEFF.COMPRESSION_PER_OCTANE_DEG
      + (mods.intercooler ? COEFF.COMPRESSION_INTERCOOLER_GAIN : 0)
      - Math.max(0, peakBoostPsi - COEFF.COMPRESSION_BOOST_REF_PSI)
        * COEFF.COMPRESSION_PER_BOOST_PSI;
    const d = compressionDeduction(engineConfig.compression, headroom);
    if (d > 0) {
      const cooling = mods.intercooler ? 'an intercooler' : 'no charge cooling';
      // Name the levers this build has NOT already pulled. Telling someone on E85 with
      // an intercooler that higher octane and charge cooling would buy it back is
      // advice they cannot act on. Because the headroom moves with boost level, backing
      // the boost off is a real answer.
      //
      // Boost is only offered ABOVE the reference, because that is the only place it
      // buys anything: the term is one-sided, so a build already at or under the
      // reference gets no headroom back for turning the boost down and would be
      // reading advice that does nothing.
      const levers = [
        fuel.bonus < MAX_OCTANE_BONUS ? 'higher octane' : null,
        mods.intercooler ? null : 'charge cooling',
        portInjected ? 'direct injection' : null,
        peakBoostPsi > COEFF.COMPRESSION_BOOST_REF_PSI
          ? `less boost than ${peakBoostPsi.toFixed(0)} psi` : null,
        'less static compression',
      ].filter(Boolean);
      score -= d;
      deductions.push(`-${d} ${engineConfig.compression.toFixed(1)}:1 static compression `
        + `outruns the knock margin this build supports at ${peakBoostPsi.toFixed(0)} psi `
        + `on ${fuel.label} with ${cooling} — ${levers.join(', ')} would buy it back`);
    }
  }
  if (!turboOn && !supercharged) {
    // Both ends of the slider are judged, against the same headroom idea as the boosted
    // branch. Judging only below 9.0:1 would charge a turbo build at 10.9:1 on 91 a point
    // while an NA build at 13.0:1 on the same fuel, reachable on the same slider, paid
    // nothing (issue #27).
    if (engineConfig.compression < 9.0) {
      score -= 10; deductions.push('-10 Low compression leaves naturally-aspirated efficiency on the table');
    } else {
      // No boost term and no intercooler: on an NA engine neither exists, so octane is
      // the whole of it.
      const direct = engineConfig.injection === 'direct';
      const headroom = COEFF.COMPRESSION_NA_BASE + fuel.bonus * COEFF.COMPRESSION_PER_OCTANE_DEG
        + (direct ? COEFF.COMPRESSION_DI_STEP : 0);
      const d = compressionDeduction(engineConfig.compression, headroom);
      if (d > 0) {
        const levers = [
          fuel.bonus < MAX_OCTANE_BONUS ? 'higher octane' : null,
          direct ? null : 'direct injection',
          'less static compression',
        ].filter(Boolean);
        score -= d;
        deductions.push(`-${d} ${engineConfig.compression.toFixed(1)}:1 static compression `
          + `outruns what ${fuel.label} supports without boost — ${levers.join(', ')} would buy it back`);
      }
    }
  }
  const highHeat = engineConfig.compression > 11.5 || (turboOn && compressor.boostCeiling > 20);
  if (highHeat && engineConfig.headMaterial === 'Cast Iron') {
    score -= 10; deductions.push('-10 High heat load without an aluminum head for cooling');
  }
  if (turboOn) {
    // Matched on `size`, never on `label`: labels are display copy, and rewording one
    // for the UI must not move the score. See TURBINE_OPTS in hardware.js.
    if (displacementL < 3.0 && (turbine.size === 'large' || compressor.size === 'large')) {
      score -= 8; deductions.push('-8 Turbo sized large for this displacement — expect heavy lag');
    }
    // Too small is judged the way a turbo shop sizes one: by airflow. A compressor that
    // chokes below what the engine asks for at the rev limit and peak boost cannot
    // supply it, so boost falls away up top; a turbine with too little flow area for
    // the displacement dams the exhaust, and back-pressure climbs with it. Both scale
    // with a twin setup, which is the point of one. The old rule matched on the size
    // label past 4.2 L, so it passed a single Medium on a 7 L V8 that needs over
    // twice what one compressor flows.
    const needKgS = turboAirflowNeedKgS(displacementL, engineConfig.redline ?? DEFAULT_REDLINE_RPM, peakBoostPsi);
    // A single Small housing on 4.2 L is where the old rule began, and stays the line.
    const areaPerL = (turbine.effectiveAreaM2 ?? TURBINE_OPTS[1].effectiveAreaM2) / displacementL;
    if (needKgS > compressor.chokeFlowKgS || areaPerL < TURBINE_OPTS[0].effectiveAreaM2 / 4.2) {
      score -= 8; deductions.push('-8 Turbo too small for this engine\'s airflow — boost will fall away near redline and exhaust back-pressure climbs (fit a bigger turbo, or twins)');
    }
  }
  // Only a pipe too small for the power costs anything in the physics (its pressure drop at
  // high flow); an oversized one gains little and loses nothing, so it is not marked.
  if (exhaustPowerCost != null ? exhaustPowerCost > 0.05 : exhaustDiaError < -0.3) {
    score -= 8; deductions.push(exhaustPowerCost != null
      ? `-8 Exhaust pipe too small for the power: its back-pressure costs about ${Math.round(exhaustPowerCost * 100)}% at the top end`
      : '-8 Exhaust pipe too small for the power: back-pressure costs the top end');
  }
  if (dutyPreview > 95) {
    score -= 12; deductions.push('-12 Injectors undersized for current demand');
  }
  score = clamp(Math.round(score), 0, 100);
  const label = score >= 90 ? 'Sound Engineering'
    : score >= 75 ? 'Reasonable'
    : score >= 55 ? 'Some Mismatches'
    : score >= 30 ? 'Poorly Matched' : 'Fighting Itself';
  return { score, label, deductions };
}

/**
 * The uncapped, competitive score for a pull.
 *
 * @param {{peakHp: number, peakTq: number, tuningScore: number, engineerScore: number}} input
 * @returns {number}
 */
export function computePullScore({ peakHp, peakTq, tuningScore, engineerScore }) {
  const cleanlinessMult = 0.35 + 0.65 * (tuningScore / 100);
  const engineeringMult = 0.7 + 0.3 * (engineerScore / 100);
  const raw = (peakHp + peakTq * 0.6) * cleanlinessMult * engineeringMult;
  return Math.round(raw);
}
