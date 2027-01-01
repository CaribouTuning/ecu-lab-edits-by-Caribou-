/**
 * The pull log's entries for what the engine management did.
 *
 * Same contract as every other event in `sweep.js`: what happened, what physically
 * caused it, and what to change. An ECU event is always about the CALIBRATION or the
 * hardware the ECU reads — the engine itself is reported by the physics events.
 */

import { RAIL_REPORT_SHARE, highPressureEvents, highPressureFix, highPressureOut } from './highPressurePump.js';
import { COEFF } from '../coefficients.js';
import { BARO_KPA, GASOLINE_STOICH, PSI_TO_KPA } from '../constants.js';
import { clamp, groupRuns, mergeNearbyRuns } from '../math.js';
import { ballisticFromMs, busiestBank } from '../point.js';
import { ECU_META } from './calibration.js';

import { setupEvents } from './fuelCauses.js';
import { LIMP_SENSORS, deadSensors } from './sensors.js';
import { circuitCode } from './faultCodes.js';
import { LINEAR_SCALES } from './sensors.js';
import { hasLiftControl } from './airPath.js';
import { hasDeac } from './deac.js';
import { read1 } from './ecuTables.js';
import { pedalCapEvents } from './pedalRequest.js';
import { bestFillingValves } from './context.js';

/**
 * How big a departure has to be before the pull log reports it — below these it is too
 * small to change a tuning decision, and reporting it would bury the entries that do.
 */
/** A lean trip this far below the boost asked for names the rows from it up, not only the top, kPa. */
const LEAN_ROWS_SPAN_KPA = 8;

const REPORT = Object.freeze({
  /** Timing pulled for noise the sensor mistook for knock, degrees. */
  FALSE_KNOCK_DEG: 0.5,
  /** Knock left running because the sensor could not hear it, degrees. */
  UNHEARD_KNOCK_DEG: 0.3,
  /** Spark GM's learned blend took out of the table, degrees. */
  LEARN_DEG: 0.5,
  /** Share of firing events that did not light, percent. */
  MISFIRE_PCT: 5,
  /** Gap between what the wideband reads and the true mixture, lambda. */
  WIDEBAND_MISREAD_LAMBDA: 0.03,
  /** Gap between the stoichiometric ratio the ECU assumes and the fuel's own, share. */
  STOICH_MISMATCH: 0.03,
});

/**
 * @param {object[]} points ECU sweep points
 * @param {object} ctx
 * @param {object} ctx.cal
 * @param {import('./strategy.js').EcuHardware} ctx.hw
 * @param {number} ctx.hardCut
 * @param {number} ctx.endRpm
 * @param {boolean} [ctx.intercooled] an aftermarket intercooler is fitted: the iatprot fix cannot ask for one
 * @param {boolean} [ctx.factoryCooler] the car's own small one is fitted: it can ask for a larger
 * @param {number} [ctx.volts] battery voltage the pull ran at
 * @param {Record<string, any>} [ctx.faults] sensors failed on LIVE, still failed on the pull
 * @param {boolean} [ctx.byBfs] the spark table is read by Nissan's base fuel schedule (loadAxis.js)
 * @param {boolean} [ctx.betterFuel] a fuel with more knock margin than this one can still be bought
 * @returns {object[]}
 */
export function ecuSweepEvents(points, { cal, hw, hardCut, endRpm, intercooled = false, factoryCooler = false, volts = 13.5, faults = {}, betterFuel = true, byBfs = false }) {
  const events = [];
  if (!points.length) return events;
  const label = (run) => (run[0].rpm === run[run.length - 1].rpm ? `${run[0].rpm} RPM` : `${run[0].rpm}–${run[run.length - 1].rpm} RPM`);
  const frac = (run) => run.length / points.length;
  const imp = (base, run) => Math.max(3, Math.round(base * (0.3 + 0.7 * frac(run))));
  const span = (run) => ({ rpmStart: run[0].rpm, rpmEnd: run[run.length - 1].rpm });
  const has = (p, k) => (p.protect ?? []).includes(k);

  events.push(...sensorEvents(points, { faults, label, imp, limp: groupRuns(points, (p) => has(p, 'limp')) }));

  if (hardCut < endRpm) {
    events.push({
      type: 'limiter', severity: 2, impact: Math.round(clamp((endRpm - hardCut) / 60, 4, 20)),
      rpmStart: Math.round(hardCut), rpmEnd: endRpm,
      msg: `Rev limiter at ${Math.round(hardCut)} RPM ended the pull ${Math.round(endRpm - hardCut)} RPM short of redline`,
      cause: `The limiter is set ${Math.abs(cal.limiter.offsetRpm)} RPM ${cal.limiter.offsetRpm < 0 ? 'below' : 'above'} the BUILD redline, and it cuts ${cal.limiter.mode === 'spark' ? 'spark' : 'fuel'} there whatever the throttle says.`,
      fix: 'On TUNE → PROTECT, raise the hard cut toward the redline if the valvetrain is good for it.',
    });
  }

  groupRuns(points, (p) => has(p, 'limiter')).forEach((run) => {
    events.push({
      type: 'limiter', severity: 1, impact: imp(6, run), ...span(run),
      msg: `Soft limiter active across ${label(run)} (${cal.limiter.mode === 'retard' ? 'retarding' : `cutting up to ${Math.max(...run.map((p) => p.cutPct ?? 0))}% of events`})`,
      cause: `The soft window starts ${cal.limiter.softWindowRpm} RPM below the hard cut. ${cal.limiter.mode === 'spark' ? 'Spark-cut events dump unburned mixture into the manifold, where it lights — that is the heat and the pops.' : cal.limiter.mode === 'retard' ? 'Retard phases the burn late, so less work reaches the piston and more heat reaches the exhaust.' : 'Fuel-cut events pump cool air through, which is why this is the gentle strategy.'}`,
      fix: 'On TUNE → PROTECT, narrow the soft-cut window so it starts closer to the hard cut, if it is eating into the power band.',
    });
  });

  groupRuns(points, (p) => has(p, 'overboost')).forEach((run) => {
    const peak = run.reduce((a, b) => (b.boostPsi > a.boostPsi ? b : a));
    events.push({
      type: 'overboost', severity: 3, impact: imp(16, run), ...span(run),
      msg: `Overboost protection tripped across ${label(run)} — boost reached past target + ${cal.boost.overboostMarginPsi} psi`,
      cause: `${cal.boost.mode === 'open' ? `Open-loop boost control holds whatever the base duty table's number holds. At ${peak.rpm} RPM that was ${peak.wgDutyBase}% duty, which holds more than the ${peak.boostTarget} psi target on this wastegate.` : 'The controller could not hold target — the wastegate ceiling is above it.'} The ECU ${cal.boost.overboostAction === 'fuel-cut' ? 'cut fuel' : 'opened the wastegate'} to protect the engine.`,
      fix: 'On TUNE → BOOST, lower the base duty in that region (or switch to closed loop) so the gate holds the target it is given.',
    });
  });

  groupRuns(points, (p) => p.gateLimited === 'spring').forEach((run) => {
    const peak = run[0];
    events.push({
      type: 'boostctl', severity: 1, impact: imp(6, run), ...span(run),
      msg: `Boost cannot be held down to target across ${label(run)} — the wastegate spring is stiffer than the target`,
      cause: `A pneumatic gate stays shut until boost reaches its spring pressure (${hw.gate?.springPsi} psi). The solenoid can only raise that, never lower it, so at ${peak.rpm} RPM a ${peak.boostTarget} psi target is unreachable from below.`,
      fix: `On BUILD → INDUCTION, fit a softer wastegate spring or an electronic actuator, or raise the boost target on TUNE → BOOST to at least the ${hw.gate?.springPsi} psi spring pressure.`,
    });
  });
  groupRuns(points, (p) => p.gateLimited === 'duty').forEach((run) => {
    events.push({
      type: 'boostctl', severity: 1, impact: imp(6, run), ...span(run),
      msg: `Wastegate at maximum duty across ${label(run)} — the target is beyond what the actuator can hold`,
      cause: `At ${cal.boost.maxDuty}% duty the gate still opens below the target. More duty is not available, so boost stops where the gate lets it.`,
      fix: 'On TUNE → BOOST, raise Maximum duty; or fit a stiffer wastegate spring on BUILD → INDUCTION; or lower the boost target on TUNE → BOOST.',
    });
  });

  // A boost cut hides its own cause: the pull logs the engine after boost came out, where the
  // mixture is fine, so Correct VE from logs never sees the cells that ran lean.
  const step = (p, re) => (p.boostSteps ?? []).find((x) => re.test(x.label))?.value;
  const request = (p) => step(p, /^Throttle request/) ?? step(p, /^Base target/) ?? p.boostTarget ?? 0;
  // Where it ran lean is the pressure it tripped at (`leanTripKpa`), which while the turbo
  // spools is below the boost asked for: naming the boost asked for sent the player to rows
  // the engine never reached, one band a pull (a B58 on E85 took 13 pulls).
  const boostCutLean = (run, tripLambda) => {
    if (cal.protect.leanAction !== 'boost-cut') return null;
    const cut = run.filter((p) => request(p) - (p.boostPsi ?? 0) > 1);
    if (!cut.length) return null;
    const asked = Math.round(BARO_KPA + Math.max(...cut.map(request)) * PSI_TO_KPA);
    const trips = cut.map((p) => p.leanTripKpa).filter((k) => k > 0);
    const from = trips.length ? Math.round(Math.min(...trips)) : asked;
    const starved = cut.filter((p) => p.pumpTripped);
    if (starved.length * 2 >= cut.length) return `It went lean because the fuel pump ran out: at about ${asked} kPa across ${label(starved)} the engine wanted more fuel than the pump can move, so the rail pressure fell. No number in the VE table can fix it, and more base pressure makes a pump move less. On BUILD → FUEL SYSTEM, fit a higher-flow fuel pump. Or ask for less boost there on TUNE → BOOST.`;
    const direct = cut.filter((p) => p.hpTripBar != null);
    // The pump also where it was behind the leanest of them, though the rest tripped on the way up.
    const leanest = cut.reduce((a, b) => ((b.leanTripLambda ?? 0) > (a.leanTripLambda ?? 0) ? b : a));
    if (direct.length * 2 >= cut.length || leanest.hpTripBar != null) return `It went lean because the high-pressure fuel pump ran out: at about ${asked} kPa across ${label(direct)} the engine wanted more fuel than it can move, so the rail pressure fell. ${highPressureFix(hw)}`;
    const maxed = cut.filter((p) => p.leanTripMaxed);
    if (maxed.length * 2 >= cut.length) return `It went lean because the injectors ran out: at about ${asked} kPa across ${label(maxed)} they were held open as long as the engine speed allows and it still wanted more fuel, so no number in the VE table can fix it. On BUILD → FUEL SYSTEM, fit larger injectors, sized to run about ${hw.directPump ? '70–75' : '80–85'}% duty at peak, and enter their flow rate on TUNE → INJECTORS. Or ask for less boost there on TUNE → BOOST.`;
    const wanted = (cut[0].afrCommanded ?? GASOLINE_STOICH) / GASOLINE_STOICH;
    const pct = Math.max(1, Math.round((tripLambda / wanted - 1) * 100));
    const rows = from < asked - LEAN_ROWS_SPAN_KPA ? `the rows from ${from} to ${asked} kPa` : `the rows around ${asked} kPa`;
    return `The protection took the boost out, so this pull logged the engine where the mixture is fine, and Correct VE from logs cannot see the cells that ran lean. It tripped at λ ${tripLambda.toFixed(2)} at ${from} kPa, asking for about ${asked} kPa: on TUNE → AIRFLOW raise the VE cells in ${rows} across ${label(cut)} by about ${pct}%, then pull again. Once the boost stays in, Correct VE from logs finishes the job.`;
  };
  groupRuns(points, (p) => has(p, 'lean')).forEach((run) => {
    // The reading that TRIPPED it: the logged point is after the protection acted, and
    // with boost out it reads richer than the limit it crossed.
    const tripped = (p) => p.leanTripLambda ?? p.sensedLambda;
    const peak = run.reduce((a, b) => (tripped(b) > tripped(a) ? b : a));
    // Not where the ECU has since cut fuel: a cut cylinder's air is in that reading.
    const misread = !(peak.cutPct > 0) && Math.abs(peak.sensedLambda - (peak.lambdaExhaust ?? peak.lambda)) > REPORT.WIDEBAND_MISREAD_LAMBDA;
    events.push({
      type: 'leanprot', severity: 2, impact: imp(12, run), ...span(run),
      msg: `Lean protection intervened across ${label(run)} (wideband read λ ${tripped(peak).toFixed(2)} against a λ ${cal.protect.leanLambda} limit)`,
      cause: misread
        ? `The wideband READ λ ${peak.sensedLambda.toFixed(2)} but the mixture was actually λ ${(peak.lambdaExhaust ?? peak.lambda).toFixed(2)}: the ECU's wideband scaling does not match the controller fitted, so the protection is acting on a number that is wrong.`
        : `Under boost the mixture was leaner than the λ ${cal.protect.leanLambda} limit, so the ECU ${cal.protect.leanAction === 'fuel-cut' ? 'cut fuel' : cal.protect.leanAction === 'torque' ? 'closed the throttle' : 'took boost out'} to save the pistons.`,
      fix: misread ? 'On TUNE → SENSORS, set the wideband scaling to match the controller.'
        : (peak.nitrousLbMin ?? 0) > 0 ? 'It went lean while the nitrous sprayed: on TUNE → NITROUS, raise Fuel correction while spraying (and on a dry kit, Dry kit fuel). The protection saved the engine; it is not a tune.'
          : boostCutLean(run, tripped(peak)) ?? 'The protection saved the engine; it is not the fix. Fix the fuelling entries in this log first. If there are none, check in this order: injector flow rate (TUNE → INJECTORS), VE table (TUNE → AIRFLOW), the boost AFR target (TUNE → FUEL), then injector duty and fuel pump (BUILD → FUEL SYSTEM).',
    });
  });

  groupRuns(points, (p) => has(p, 'egt')).forEach((run) => {
    // The reading that tripped it, not the cooler one logged after the enrichment acted.
    const egtOf = (p) => p.egtTripC ?? p.egt;
    const peak = run.reduce((a, b) => (egtOf(b) > egtOf(a) ? b : a));
    events.push({
      type: 'egtprot', severity: 1, impact: imp(6, run), ...span(run),
      msg: `Component protection enriching across ${label(run)} (EGT ${egtOf(peak)} °C against a ${cal.protect.egtLimitC} °C limit)`,
      cause: `The exhaust was hotter than the ${hw.turboOn ? 'turbine and exhaust valves' : 'exhaust valves and catalytic converter'} are calibrated for, so the ECU added fuel. Extra fuel absorbs heat evaporating and leaves the burn cooler — at the cost of fuel and some power.${(peak.nitrousLbMin ?? 0) > 0 ? ' Nitrous raises exhaust heat on its own: more fuel burns every cycle, and the retard it needs finishes the burn later.' : ''}`,
      fix: (peak.nitrousLbMin ?? 0) > 0
        // Leaner than 11.5:1 while spraying, the spray fuel is the lever; at it already, the
        // heat is the shot's own, and only a smaller shot takes it out.
        ? (peak.afr > 11.6
          ? `It ran ${peak.afr.toFixed(1)}:1 while spraying: raise Fuel correction while spraying on TUNE → NITROUS until the spray reads about 11.5:1, and keep the retard while spraying to what the knock needs (more burns later and hotter in the exhaust).`
          : `It already ran ${peak.afr.toFixed(1)}:1 while spraying, so the heat is the shot's own: run a smaller shot on TUNE → NITROUS, or leave the protection to enrich, which is it doing its job. More retard while spraying than the knock needs makes it hotter.`)
        : 'High EGT means the burn is finishing late. First check this range is not losing timing to knock retard (a knock entry in this log). Then set a slightly richer WOT AFR target here on TUNE → FUEL, so the calibration does on purpose what the protection is doing for you.',
    });
  });

  // ---- NITROUS. What the kit did on this pull, in the terms a nitrous tuner reads it.
  const kit = hw.nitrous;
  if (kit && cal.nitrous) {
    const n = cal.nitrous;
    const spraying = (p) => (p.nitrousLbMin ?? 0) > 0;
    groupRuns(points, (p) => has(p, 'nitrous lean')).forEach((run) => {
      // The points log the engine after the spray went off, so what caused it is read where it tripped.
      const inj = run.some((p) => p.fuelLimited || p.nitrousTrip?.maxed);
      const pump = run.some((p) => p.fuelStarved || p.nitrousTrip?.starved);
      const psi = Math.max(0, ...run.map((p) => p.nitrousTrip?.psi ?? 0));
      const hot = psi > COEFF.N2O_REF_BOTTLE_PSI;
      // The base tune under-fuelling shows up first on the spray, where the lean-cut
      // limit is tighter: a VE table reading well under what the engine fills starves
      // it of fuel whether the nitrous flows or not. More kit fuel would only paper over
      // that until the nitrous stops.
      const worst = run.reduce((a, b) => (b.sensedLambda > a.sensedLambda ? b : a));
      const baseLean = worst.ve > 0 && worst.veTable / worst.ve - 1 < -0.08;
      const baseCause = `The base fuelling is short, not the kit: the VE table says ${worst.veTable}% here where the engine actually fills ${worst.ve}%, so the ECU fuels for less air than it gets, spraying or not.`;
      const baseFix = 'Correct VE on TUNE → AIRFLOW in this range first (Correct VE from logs, then Apply all), then check the spray mixture again. Leave the nitrous fuel alone until then.';
      events.push({
        type: 'nitrouslean', severity: 3, impact: imp(18, run), ...span(run),
        msg: `Lean cut shut the nitrous off across ${label(run)} — the wideband read leaner than λ ${n.leanCutLambda.toFixed(2)} while spraying`,
        cause: baseLean && !inj && !pump ? baseCause
          : kit.kit === 'dry'
          ? inj
            ? `A dry kit's fuel goes through the injectors, and on top of what the engine already needs they ran out of time: the nitrous got its oxygen and not its fuel.`
            : n.dryFuelPct < 100
              ? `This is a dry kit, so the ECU adds its fuel — and it is set to ${n.dryFuelPct}% of what a ${kit.shotHp} shot needs. The nitrous's oxygen had too little to burn with.`
              : hot
                ? `The dry-kit fuel is set for the rated shot, but the bottle was at ${psi} psi and the jets are rated at ${COEFF.N2O_REF_BOTTLE_PSI}, so more nitrous flowed than the fuel was set for.`
                : `The dry-kit fuel is set for the rated shot, and at ${psi} psi the bottle flowed no more than that. The mixture was already close to the lean cut's limit, and the spray took it past.`
          : pump
            ? `A wet kit's fuel jet runs off the same pump as the injectors. With the nitrous on, the pump could not hold rail pressure for both, and the kit's fuel fell with it while the nitrous did not.`
            : hot
              ? `A wet kit meters its fuel at a fixed fuel pressure, so it does not follow the bottle: at ${psi} psi, over the ${COEFF.N2O_REF_BOTTLE_PSI} the jets are rated at, more nitrous flowed through the same fuel.`
              : `The fuel pressure held, and at ${psi} psi the bottle flowed no more than the kit is jetted for. The mixture was already close to the lean cut's limit, or the limit is set tighter than the mixture the kit makes.`,
        fix: baseLean && !inj && !pump ? baseFix
          : kit.kit === 'dry'
          ? inj
            ? 'On BUILD → FUEL SYSTEM, fit larger injectors (then set TUNE → INJECTORS to match), or spray a smaller shot.'
            : n.dryFuelPct < 100
              ? 'On TUNE → NITROUS, raise the dry kit fuel to at least 100% for this shot.'
              : `On TUNE → NITROUS, raise Fuel correction while spraying a few points at a time${hot ? ', or let the bottle cool to 85 °F so it flows what the kit is rated for, not more' : ''}. Check the lean-cut limit too (λ ${n.leanCutLambda.toFixed(2)} now).`
          : pump
            ? 'Fit a bigger fuel pump on BUILD → FUEL SYSTEM: it has to feed the engine and the kit together.'
            : `${hot ? 'Let the bottle cool to 85 °F (about 920 psi), or raise' : 'Raise'} Fuel correction while spraying on TUNE → NITROUS a few points at a time. Check the lean-cut limit there too (λ ${n.leanCutLambda.toFixed(2)} now).`,
      });
    });
    // Real knock only — commanded timing past the knock limit, as the base knock entry
    // reads it. The controller's retard also answers valvetrain noise, which is the
    // false-knock entry's; counting it here asked for 20° of nitrous retard on a cam
    // whose threshold had not been relearned.
    mergeNearbyRuns(groupRuns(points, (p) => spraying(p) && p.margin < 0), 600).forEach((run) => {
      const worst = Math.max(...run.map((p) => -p.margin));
      events.push({
        type: 'nitrousknock', severity: 3, impact: imp(14, run), ...span(run),
        msg: `Knock while spraying across ${label(run)} — timing up to ${worst.toFixed(1)}° past the knock limit`,
        cause: `The nitrous's extra oxygen and heat raise cylinder pressure and temperature, so the knock limit drops while it flows. The retard while spraying is ${n.retardDeg}°; this engine needed about ${worst.toFixed(1)}° more on top of it here.`,
        fix: `On TUNE → NITROUS, raise the retard while spraying to about ${Math.ceil(n.retardDeg + worst + 1)}°, or run higher-octane fuel on BUILD → FUEL SYSTEM. The rule of thumb is 2° per 50 hp of shot: ${Math.round(kit.shotHp / 25)}° for this ${kit.shotHp} shot, more on pump gas with a knock-limited base table.`,
      });
    });
    const sprayPts = points.filter(spraying);
    if (sprayPts.length) {
      const psi = sprayPts[0].bottlePsi;
      const shotShare = Math.round(Math.sqrt(Math.max(0, psi) / COEFF.N2O_REF_BOTTLE_PSI) * 100);
      if (psi < 850) {
        events.push({
          type: 'bottle', severity: 1, impact: imp(8, sprayPts), ...span(sprayPts),
          msg: `Bottle pressure only ${psi} psi — the jets flowed about ${shotShare}% of the rated shot`,
          cause: `Nitrous is stored as a liquid under its own vapour pressure, which is set by the bottle's temperature, not by how full it is. The jets are sized for about 950 psi; a cold bottle pushes less through them${kit.kit === 'wet' ? ', and a wet kit\'s fuel does not drop with it, so the nitrous mixture runs rich' : ''}.`,
          fix: 'On BUILD → INDUCTION, switch the bottle heater on: it holds about 85 °F, which is 920-950 psi.',
        });
      } else if (psi > 1000) {
        events.push({
          type: 'bottle', severity: 2, impact: imp(10, sprayPts), ...span(sprayPts),
          msg: `Bottle pressure ${psi} psi — hotter than the jets are sized for`,
          cause: `Past about 90 °F the bottle's pressure climbs fast toward nitrous's critical point (97.6 °F, ~1,050 psi). More pressure pushes more nitrous through the same jet${kit.kit === 'wet' ? ' but not more fuel, so a wet kit runs lean' : ''}.`,
          fix: 'Let the bottle cool to about 85 °F before the pass; a heater holds it there rather than above.',
        });
      }
    }
    if (n.minRpm < 2500 && kit.shotHp >= 100 && sprayPts.some((p) => p.rpm < 2500)) {
      const low = sprayPts.filter((p) => p.rpm < 2500);
      events.push({
        type: 'nitrouswindow', severity: 2, impact: imp(10, low), ...span(low),
        msg: `Spraying a ${kit.shotHp} shot from ${n.minRpm} RPM`,
        cause: 'Low in the rev range the engine moves little air, so the same shot is a far bigger share of the charge: cylinder pressure spikes, and a wet kit\'s fuel can pool in the intake and light — an intake backfire.',
        fix: 'On TUNE → NITROUS, start the window at 3,000 RPM or later for this shot.',
      });
    }
  }

  groupRuns(points, (p) => has(p, 'iat')).forEach((run) => {
    const peak = run.reduce((a, b) => (b.sensedIat > a.sensedIat ? b : a));
    const pulled = (peak.sensedIat - cal.protect.iatLimitC) * cal.protect.iatRetardPerC;
    events.push({
      type: 'iatprot', severity: 1, impact: imp(6, run), ...span(run),
      msg: `Intake-temperature protection pulling timing across ${label(run)} (intake air up to ${Math.round(peak.sensedIat)} °C against a ${cal.protect.iatLimitC} °C limit)`,
      cause: `Hot intake air knocks sooner, so the ECU takes ${cal.protect.iatRetardPerC}° of timing out for every degree over the limit — about ${pulled.toFixed(1)}° here, whatever the SPARK table says.`,
      // An intercooler already fitted cannot be fitted again: the boost there is the lever.
      fix: intercooled
        ? `The intercooler is already doing its work: the charge comes out of the compressor too hot for it at this boost. Lower the boost target across ${label(run)} on TUNE → BOOST (Boost target curve)${betterFuel ? ', or run better fuel, which takes the heat with less retard' : ''}. Raising the IAT limit on TUNE → PROTECT only removes the safety net.`
        : `Cool the charge: fit ${factoryCooler ? 'a larger' : 'an'} intercooler on BUILD → INDUCTION, or lower the boost target on TUNE → BOOST. Raising the IAT limit on TUNE → PROTECT only removes the safety net.`,
    });
  });

  // A knock cut hides its own cause, as a lean cut does: the pull logs the engine at the boost
  // left after the cut, often clean, so no knock entry stands above this one to follow.
  const hiddenKnock = (run) => {
    const cut = run.filter((p) => (p.knockTripDeg ?? 0) > 0 && request(p) - (p.boostPsi ?? 0) > 1);
    if (!cut.length) return null;
    const trip = Math.max(...cut.map((p) => p.knockTripDeg));
    const asked = Math.round(BARO_KPA + Math.max(...cut.map(request)) * PSI_TO_KPA);
    const take = Math.max(2, Math.round(trip - 1));
    // The row that boost reads: its pressure, or on a BFS axis the pulse its air would make, scaled
    // from the boost the point did run.
    const worst = cut.reduce((a, b) => (request(b) > request(a) ? b : a));
    const at = (kpa) => (byBfs && worst.map > 0 ? `${((worst.bfs * kpa) / worst.map).toFixed(1)} ms` : `${kpa} kPa`);
    // While the turbo spools the knock was met on the way up: naming only the boost asked for sent
    // the player to rows the engine never reached, pull after pull, and the cells that knocked kept
    // their spark (a VQ35DE at 14 psi on a big turbine never came clean).
    const from = Math.min(asked, ...cut.map((p) => p.knockTripKpa).filter((k) => k > 0));
    const rows = asked - from > 8 ? `in the rows from ${at(from)} up to ${at(asked)}` : `in the rows around ${at(asked)}`;
    return `The protection took the boost out, so this pull logged the engine below the boost that knocked, and the knock entry it would have made is not here. It tripped with the knock control pulling ${trip.toFixed(1)}° ${asked - from > 8 ? `at about ${from} kPa, on the way to the ${asked} kPa asked for` : `asking for about ${asked} kPa`}: on TUNE → SPARK take about ${take}° out of the cells ${rows} across ${label(cut)}, then pull again. ${betterFuel ? 'Better fuel or less' : 'Less'} boost there (BUILD) raises or meets the limit instead.`;
  };
  groupRuns(points, (p) => has(p, 'knock')).forEach((run) => {
    // Point at the entry that is actually driving it: noise, the spray, or real knock.
    const fromNoise = run.some((p) => (p.knockFalse ?? 0) > REPORT.FALSE_KNOCK_DEG);
    const fromSpray = run.some((p) => (p.nitrousLbMin ?? 0) > 0 && p.margin < 0);
    const source = [fromNoise ? 'the false-knock entry (relearn the knock threshold on TUNE → SPARK)' : null,
      fromSpray ? 'the knock-while-spraying entry (retard while spraying on TUNE → NITROUS)' : null]
      .filter(Boolean);
    events.push({
      type: 'knockprot', severity: 2, impact: imp(10, run), ...span(run),
      msg: `Knock protection cut boost across ${label(run)}`,
      cause: `Knock control was pulling more than ${cal.protect.knockRetardDeg}° — running that much retard is hot and inefficient, so the ECU took ${cal.protect.knockBoostCutPsi} psi out as well.`,
      fix: source.length || !hiddenKnock(run)
        ? `This follows from ${source.length ? source.join(' and ') : 'the knock entry in this log (AFR target, then timing, in those cells on TUNE → FUEL and TUNE → SPARK)'}: fix ${source.length > 1 ? 'those' : 'that'} and this goes away. Lowering the boost target there on TUNE → BOOST also works. With the boost cut, this pull never reached the boost rows above here at these speeds: once it stays in, the next pull runs them for the first time and may find their limits too, so expect to set a few more cells then.`
        : hiddenKnock(run),
    });
  });

  // GM's low-octane blend: the spark came out of the table before knock control saw it, so a
  // log that knocks nowhere can still run less timing than the player typed. A note, not a
  // fault: whatever knocked has an entry of its own.
  const learnt = points.filter((p) => (p.learnDeg ?? 0) >= REPORT.LEARN_DEG);
  if (learnt.length) {
    const worst = learnt.reduce((a, b) => (b.learnDeg > a.learnDeg ? b : a));
    const moved = points.some((p, i) => i > 0 && p.knockLearn > points[i - 1].knockLearn);
    events.push({
      type: 'knocklearn', severity: 1, impact: 0, note: true, ...span(learnt),
      msg: `Knock learn took up to ${worst.learnDeg.toFixed(1)}° out of your spark table across ${label(learnt)}`,
      cause: `This ECU runs a blend of two spark tables, and it had learned ${Math.round(worst.knockLearn)}% of the way to the low-octane one at ${worst.rpm} RPM. ${moved ? 'Knock in this pull pushed it further that way.' : 'It learned that from knock before this pull, and it comes back slowly.'}`,
      fix: moved
        ? 'Fix the knock first: follow the knock entry in this log. Then on TUNE → SPARK press Reset knock learn, and pull again to see your own table run.'
        : 'If the knock is fixed, press Reset knock learn on TUNE → SPARK and pull again. Do not add timing to make up for it: the ECU gives this back by itself, and the table would then be too far advanced.',
    });
  }

  groupRuns(points, (p) => has(p, 'duty')).forEach((run) => {
    // Protection fires on the busier of the two banks. Name the kit when it is the bank
    // that ran out, or the player is told to size up injectors that have room. `portDuty`
    // exists only when a kit is sent fuel, so without one this is the plain wording.
    // (The points are post-cut, so the test is which bank was busier, not whether it
    // still shows more than the limit.)
    const busiest = run.reduce((a, b) => (busiestBank(b).duty > busiestBank(a).duty ? b : a));
    const { port } = busiestBank(busiest);
    // Told the wrong injector size, the ECU over- or under-pulses all of them: the duty means
    // nothing until that is put right, and bigger injectors would only move the error.
    const wrongSize = !port && hw.injectorCc && hw.ecuInjectorCc && Math.abs(hw.injectorCc / hw.ecuInjectorCc - 1) > 0.03;
    events.push({
      type: 'dutyprot', severity: 2, impact: imp(8, run), ...span(run),
      msg: `${port ? 'Port kit duty' : 'Injector duty'} protection cut boost across ${label(run)}`,
      cause: port
        ? `Port kit duty passed ${cal.protect.dutyLimitPct}%. Beyond it the port injectors cannot add fuel as boost adds air: the port share table is sending the kit more of the fuel than it can flow.`
        : `Duty passed ${cal.protect.dutyLimitPct}%. Beyond it the injectors cannot add fuel as boost adds air.`,
      fix: port
        ? 'On BUILD → FUEL SYSTEM, fit a larger port injection kit (then set its ECU scaling on TUNE → INJECTORS), or lower the port share where it runs out on TUNE → INJECTORS so the direct injectors carry more. Or lower the boost target on TUNE → BOOST.'
        : wrongSize ? `Set the injector flow rate on TUNE → INJECTORS first: the ECU is set for ${hw.ecuInjectorCc} cc and ${hw.injectorCc} cc are fitted, so this duty is not what the engine needs. Then pull again before buying anything.`
        : `On BUILD → FUEL SYSTEM, fit larger injectors — sized to run about ${hw.directPump ? '70–75' : '80–85'}% duty at peak — and enter their flow rate on TUNE → INJECTORS. Or lower the boost target on TUNE → BOOST.`,
    });
  });

  // Injectors too big for the fuel this load needs: they never fully open, deliver less
  // than the ECU calculated, and the mixture misses (#39).
  const shortest = (p) => Math.min(p.ballistic ? p.injOpen : Infinity, p.portBallistic ? p.portOpen : Infinity);
  groupRuns(points, (p) => p.ballistic || p.portBallistic).forEach((run) => {
    const peak = run.reduce((a, b) => (shortest(b) < shortest(a) ? b : a));
    const port = !!peak.portBallistic && !(peak.ballistic && peak.injOpen <= peak.portOpen);
    const cc = port ? hw.portKit?.injectorCc : hw.injectorCc;
    const open = port ? peak.portOpen : peak.injOpen;
    // To the open time's own precision: rounded to 0.43 ms, 1300 cc's 0.433 would read as
    // shorter than an opening of 0.431 ms this event calls short of it.
    const need = ballisticFromMs(cc).toFixed(3);
    // The value to type: the threshold rounded UP to a step the field holds. Rounded to
    // nearest it can land just under the threshold (0.43 ms for 1300 cc's 0.433), and
    // following the advice exactly would leave this event firing. The kit has its own field.
    const minPw = ECU_META.find((m) => m.path === (port ? 'injector.portMinPwMs' : 'injector.minEffPwMs'));
    const setTo = (Math.ceil(ballisticFromMs(cc) / minPw.step - 1e-9) * minPw.step).toFixed(minPw.decimals);
    events.push({
      type: 'ballistic', severity: 2, impact: imp(6, run), ...span(run),
      msg: `${port ? 'Port injectors' : 'Injectors'} too big for this load across ${label(run)}: open ${open} ms, short of the ${need} ms a ${cc}cc injector needs to lift fully`,
      cause: `At this load each cylinder needs so little fuel that the ${cc}cc injectors are open only ${open} ms. Below about ${need} ms the needle never reaches full lift, so they deliver less than the ECU calculated, and the mixture runs lean and varies from pulse to pulse. A bigger injector passes the same fuel in less time, so it falls in there first, and most at idle and light load, where an engine spends most of its life.`,
      fix: port
        ? `On TUNE → INJECTORS, set the port kit minimum pulse to about ${setTo} ms: where the port share would open the kit for less, the ECU hands that share to the direct injectors, as the factory value does. Or lower the port share at light load, so the port set only comes in where the direct injectors run out.`
        : `On TUNE → INJECTORS, set the minimum effective pulse to about ${setTo} ms. The engine idles slightly rich but steady, and the trims pull it back. If it still sits past the trim limit, the injectors are too big for this engine: fit smaller ones on BUILD → FUEL SYSTEM${hw.cfg?.injection === 'direct' && !hw.portKit ? ', or keep smaller direct injectors and add a port injection kit for the top end' : ''}.`,
    });
  });

  // One note for the whole pull: it is one table, and a factory plateau held by boost
  // drops in and out of the limit as the torque wanders round it, which read as three.
  mergeNearbyRuns(groupRuns(points, (p) => has(p, 'torque') && !has(p, 'limp')), Infinity).forEach((run) => {
    const peak = run[0];
    events.push({
      type: 'torquelimit', severity: 1, impact: imp(6, run), ...span(run),
      msg: `Torque held to the calibration's limit (${peak.torqueLimitNm} Nm at ${peak.rpm} RPM)${/** @type {any} */ (run).intermittent ? ' on and off' : ''} across ${label(run)}, by ${cal.torque.method}`,
      cause: cal.torque.method === 'spark'
        ? 'Spark retard took the torque out: the burn phases late, so less of it pushes the piston and more of it heats the exhaust.'
        : cal.torque.method === 'throttle' ? 'The throttle closed to hold torque at the limit — the cleanest way, less air and less fuel.'
          : cal.torque.method === 'boost' ? 'Boost was reduced to hold torque at the limit.' : 'Cylinders were cut to hold torque at the limit.',
      fix: `This is the engine computer's own torque limit, not a fault: a factory turbo engine is rated as a torque plateau and its computer trims ${cal.torque.method === 'boost' ? 'boost' : 'torque'} to hold it (the hardware could make more). While it holds, asking for more boost or more timing changes nothing: the computer takes it back out. This is what holds the power. To go further, raise Crank torque limit by RPM on TUNE → TORQUE where the engine's own pistons and rods, and the drivetrain, can take it (the maker set it to protect all of them), then tune what the extra load needs: the boost, the mixture and the timing, a step at a time, reading this log after each pull.`,
      note: true,
    });
  });

  events.push(...pedalCapEvents(points, cal, hw.factoryPedalId, { groupRuns, span, imp, label }));

  groupRuns(points, (p) => has(p, 'oil')).forEach((run) => {
    events.push({
      type: 'oilprot', severity: 3, impact: imp(20, run), ...span(run),
      msg: `Oil pressure protection cut fuel across ${label(run)}`,
      cause: `Oil pressure (${run[0].oilKpa} kPa) was below the minimum the calibration asks for at that speed.`,
      fix: 'On TUNE → PROTECT, check the minimum oil pressure curve is not set above what a healthy hot engine makes. If it is right, the engine has an oil-pressure fault — stop pulling it.',
    });
  });

  // A direct engine's own pump, on the cam (highPressurePump.js): named apart from the one in the tank.
  if (hw.directPump) {
    events.push(...highPressureEvents(groupRuns(points, (p) => highPressureOut(p) && (p.hpTripBar != null || p.hpRail < RAIL_REPORT_SHARE * p.hpTarget)), { hw, label, span, imp }));
  }

  groupRuns(points, (p) => (has(p, 'fuelpressure') && p.hpTripBar == null) || p.fuelStarved || p.pumpTripped).forEach((run) => {
    const peak = run.reduce((a, b) => (b.railDp < a.railDp ? b : a));
    // Out of pump at any point of the run is the cause, though a protection that then took the boost
    // out leaves the logged point with the pump keeping up.
    const pumpOut = run.some((p) => p.fuelStarved || p.pumpTripped);
    events.push({
      type: 'rail', severity: 2, impact: imp(12, run), ...span(run),
      msg: `Fuel rail sagging across ${label(run)} — ${peak.railDp} kPa across the injectors`,
      cause: pumpOut
        ? `The engine wanted more fuel than the pump could supply (${peak.pumpLph} L/h at this pressure), so rail pressure fell until the injectors flowed only what the pump delivered. Every cylinder leans together.${peak.fuelStarved ? '' : ' The protection then took the boost out, so the pressure logged here is after it.'}${hw.cfg?.injection === 'direct' ? ' On a direct-injected engine this is the pump in the tank, which feeds the high-pressure pump on the engine.' : ''}`
        : `The pressure across the injectors fell below ${cal.protect.fuelMinDeltaKpa} kPa. ${hw.fuelSystem?.regulator === 'returnless' ? 'On a returnless rail, boost pushes back on the injector tips: the rail is fixed above atmosphere, so every psi of boost is a psi less across the injector.' : ''}`,
      fix: pumpOut ? 'Fit a higher-flow fuel pump on BUILD → FUEL SYSTEM.' : 'On BUILD → FUEL SYSTEM, raise base fuel pressure or fit a return-style (manifold-referenced) regulator; or turn on pressure compensation on TUNE → INJECTORS.',
    });
  });

  groupRuns(points, (p) => (p.knockFalse ?? 0) > REPORT.FALSE_KNOCK_DEG).forEach((run) => {
    const peak = run.reduce((a, b) => (b.knockFalse > a.knockFalse ? b : a));
    events.push({
      type: 'falseknock', severity: 2, impact: imp(14, run), ...span(run),
      msg: `False knock across ${label(run)} — the ECU retarded up to ${peak.knockFalse.toFixed(1)}° for valvetrain noise`,
      cause: `The knock sensor hears the valves closing as well as detonation, and that noise grows with the square of engine speed and with spring force. At ${peak.rpm} RPM the noise (${peak.knockNoise} V) crosses the threshold, so the ECU pulls timing from an engine that is not knocking.`,
      fix: 'On TUNE → SPARK, raise the knock threshold in that RPM range to just above the noise. Changing the cam or springs changes the noise — the threshold has to be re-learned after either.',
    });
  });

  groupRuns(points, (p) => (p.knockUnheard ?? 0) > REPORT.UNHEARD_KNOCK_DEG).forEach((run) => {
    const peak = run.reduce((a, b) => (b.knockUnheard > a.knockUnheard ? b : a));
    events.push({
      type: 'unheardknock', severity: 3, impact: imp(16, run), ...span(run),
      msg: `Knock the ECU could not hear across ${label(run)} — up to ${peak.knockUnheard.toFixed(1)}° past the limit, uncorrected`,
      cause: cal.ignition.knockEnabled
        ? 'The knock threshold sits so far above the sensor\'s signal that light-to-moderate detonation never crosses it. Nothing retards, and the engine keeps knocking.'
        : 'Knock control is switched off, so nothing retards the timing when the end gas autoignites.',
      fix: cal.ignition.knockEnabled ? 'On TUNE → SPARK, lower the knock threshold to just above the valvetrain noise so knock control can hear real detonation, then pull timing in those cells.' : 'On TUNE → SPARK, turn knock control back on, then pull timing in those cells.',
    });
  });

  groupRuns(points, (p) => (p.misfire ?? 0) > REPORT.MISFIRE_PCT && !(p.cutPct > 0)).forEach((run) => {
    const peak = run.reduce((a, b) => (b.misfire > a.misfire ? b : a));
    const spark = peak.sparkKvNeed > peak.sparkKvHave - 2;
    events.push({
      type: 'misfire', severity: 3, impact: imp(18, run), ...span(run),
      msg: `Misfire across ${label(run)} (up to ${peak.misfire}% of events)`,
      cause: spark
        ? `The plug gap needs ${peak.sparkKvNeed} kV to break down at this cylinder pressure, and the coil can make ${peak.sparkKvHave} kV at this dwell. Boost and advance both raise the gas density at the gap, and it takes more voltage to arc through denser gas.`
        : `The mixture (λ ${peak.lambda}) is outside what a flame will cross — it lights at the plug and dies.`,
      fix: spark ? 'Close the plug gap or fit higher-output coils on BUILD → IGNITION, or raise coil dwell on TUNE → SPARK.' : 'The mixture is too far off to light. Fix the fuelling entries in this log first: injector flow rate (TUNE → INJECTORS), the fuel the ECU assumes and the AFR target (TUNE → FUEL).',
    });
  });

  if (hasLiftControl(hw.cfg, cal.vvt)) events.push(...vvelEvents(points, { hw, label, span, imp }));
  if (hasDeac(hw.cfg, cal)) events.push(...deacEvents(points, { cal, cyl: hw.derived?.cyl ?? 8, label, span, imp }));

  // Sequential turbos left on one for too long: it runs out of exhaust to work with.
  groupRuns(points, (p) => p.turbos === 1 && p.rpm >= 3000 && p.boostTarget != null
    && p.boostTarget - p.boostPsi > Math.max(1.5, p.boostTarget * 0.15)).forEach((run) => {
    const last = run[run.length - 1];
    events.push({
      type: 'sequence', severity: 2, impact: imp(12, run), ...span(run),
      msg: `Still on one turbo across ${label(run)}: ${last.boostPsi.toFixed(1)} of ${last.boostTarget.toFixed(1)} psi at ${last.rpm} RPM`,
      cause: `The second turbo joins at ${cal.sequential?.changeoverRpm ?? hw.cfg.sequential.changeoverRpm} RPM. Until then all the exhaust goes through one small turbine, which holds ${Math.round(last.emp)} kPa ahead of it here, and its power goes on pushing gas out instead of making boost.`,
      fix: `On TUNE → BOOST, bring Second turbo joins down to ${run[0].rpm} RPM or lower.`,
    });
  });

  // Reading high: its own fault. The scaling has its own words below.
  const highRun = groupRuns(points, (p) => p.sensedMap > p.map + 6);
  highRun.slice(0, 1).forEach((run) => {
    const peak = run[run.length - 1];
    const scaled = cal.sensors.map === 'auto' || cal.sensors.map === hw.sensorHw?.map;
    events.push({
      type: 'mapsensor', severity: 3, impact: imp(18, run), ...span(run),
      msg: `MAP reading high across ${label(run)}: the ECU reads ${peak.sensedMap} kPa at a true ${peak.map} kPa`,
      cause: `${scaled ? 'The scaling matches the sensor fitted, so the sensor itself (or its wiring) has drifted.' : 'The MAP scaling in the ECU does not match the sensor fitted, so every voltage is converted to the wrong pressure.'} The ECU believes there is more air than there is and gives fuel for it.`,
      fix: scaled
        ? 'Key on, engine off, the MAP should read the air outside, about 100 kPa at sea level. If it does not, replace the sensor: on the ECU page of the engine stand, set it back to Healthy under Conditions & fault injection. Do not bend the VE table around it.'
        : 'Set the MAP scaling for the sensor fitted on TUNE → SENSORS, then pull again.',
    });
  });

  const satRun = groupRuns(points, (p) => p.sensedMap < p.map - 6);
  satRun.forEach((run) => {
    const peak = run[run.length - 1];
    events.push({
      type: 'mapsensor', severity: 3, impact: imp(18, run), ...span(run),
      msg: `MAP reading wrong across ${label(run)} — ECU reads ${peak.sensedMap} kPa at a true ${peak.map} kPa`,
      cause: hw.sensorHw?.map === '1bar' && peak.map > 105
        ? 'A 1-bar MAP sensor cannot report boost: its output tops out at atmospheric. The ECU reads every boosted point as 100 kPa, so it fuels for the wrong air and uses the part-throttle rows of every table.'
        : 'The MAP scaling in the ECU does not match the sensor fitted, so every voltage is converted to the wrong pressure.',
      fix: (() => {
        // The smallest sensor that reads past the highest true pressure of the pull.
        const top = Math.max(...run.map((p) => p.map));
        const fits = Object.values(LINEAR_SCALES.map).filter((m) => m.max >= top * 1.05).sort((a, b) => a.max - b.max)[0];
        return fits
          ? `On BUILD → INDUCTION, fit a MAP sensor that reads past the ${Math.round(top)} kPa this engine makes — the ${fits.label.split(' (')[0]} — then set the matching MAP scaling on TUNE → SENSORS.`
          : `This engine makes ${Math.round(top)} kPa, past every MAP sensor offered: lower the boost target on TUNE → BOOST until a 4 bar sensor reads it, and set the matching MAP scaling on TUNE → SENSORS.`;
      })(),
    });
  });

  const stoichRun = points.filter((p) => p.ecuStoich && Math.abs(p.ecuStoich / hw.fuel.stoich - 1) > REPORT.STOICH_MISMATCH);
  if (stoichRun.length) {
    const p = stoichRun[0];
    events.push({
      type: 'fueltype', severity: 3, impact: Math.round(clamp(Math.abs(p.ecuStoich / hw.fuel.stoich - 1) * 60, 10, 36)),
      msg: `The ECU is fuelling for a ${p.ecuStoich}:1 fuel with a ${hw.fuel.stoich.toFixed(1)}:1 fuel in the tank`,
      cause: 'Fuel mass is air mass divided by lambda times the stoichiometric ratio. With the wrong ratio in the ECU every cylinder gets the wrong fuel, whatever the AFR table says.',
      fix: hw.flexTank
        ? 'This is a flex tank: fit the ethanol sensor on BUILD → FUEL SYSTEM and turn on "Use ethanol sensor" on TUNE → FUEL, so the ECU fuels for the blend it measures.'
        : 'On TUNE → FUEL, set the fuel the ECU assumes back to "Matches tank".',
    });
  }

  events.push(...setupEvents(points, { cal, hw, volts }));

  const wbMis = (hw.sensorHw?.wideband ?? 'lambda-0.5-1.5') !== cal.sensors.wideband
    && points.find((p) => p.openLoop === false && Math.abs(p.sensedLambda - (p.lambdaExhaust ?? p.lambda)) > REPORT.WIDEBAND_MISREAD_LAMBDA);
  if (wbMis) {
    events.push({
      type: 'wideband', severity: 2, impact: 10,
      msg: `Closed loop is holding the wideband READING on target while the mixture sits at λ ${wbMis.lambda}`,
      cause: 'The ECU converts the wideband\'s voltage with a different line from the one the controller outputs, so "λ 1.00" on its screen is not λ 1.00 in the exhaust. Closed loop trims until the reading agrees, which drives the real mixture off target.',
      fix: 'On TUNE → SENSORS, set the wideband scaling to match the controller fitted.',
    });
  }

  return events;
}

/**
 * Air a full-throttle lift setting may give away before the log says so, percent of the best
 * filling. Nissan's own full-load column gives away up to about 5% of the model's best (at 1,500
 * RPM), so a smaller limit would call the factory table wrong.
 */
const VVEL_LOST_AIR_PCT = 8;

/**
 * What a part-load log says about limits set wrong for cylinder deactivation (deac.js).
 * @param {any[]} points
 * @param {{cal: any, cyl: number, label: (run: any[]) => string, span: (run: any[]) => any, imp: (base: number, run: any[]) => number}} at
 */
function deacEvents(points, { cal, cyl, label, span, imp }) {
  const short = points.filter((p) => p.deacShort);
  if (short.length) {
    const p = short[0];
    return [{
      type: 'deac', severity: 1, impact: imp(6, short), ...span(short),
      msg: `Cylinder deactivation is allowed more torque than four cylinders can make across ${label(short)}`,
      cause: `At ${p.rpm} RPM this load is under the ${Math.round(read1(cal.deac.maxNm, p.rpm))} Nm line, but four cylinders with the throttle wide open fall short of it, so the ECU kept all of them on.`,
      fix: 'On TUNE → VVT, bring Most torque on four down around that speed. The factory line stops where four cylinders still have air in hand.',
    }];
  }
  // Four cylinders past the closed-loop line: the ECU goes to its richer full-load mixture.
  const rich = points.filter((p) => p.cylinders < cyl && p.sensedMap >= cal.fuel.openLoopKpa);
  if (!rich.length) return [];
  const p = rich[0];
  return [{
    type: 'deac', severity: 1, impact: imp(4, rich), ...span(rich),
    msg: `Four cylinders run past closed loop across ${label(rich)}`,
    cause: `Doing the work of eight takes them to ${Math.round(p.map)} kPa at ${p.rpm} RPM, where the ECU stops trimming and the AFR table asks for a richer mixture. That fuel eats the saving.`,
    fix: 'On TUNE → VVT, bring Most torque on four down around that speed, so the other cylinders come back first.',
  }];
}

/** What each failed sensor leaves the ECU doing on a full pull. */
const SENSOR_LOSS = {
  map: ['MAP sensor', 'it assumes the air outside the engine, so it no longer knows what boost is there'],
  iat: ['Intake air temperature sensor', 'it uses 40 °C for the intake air, whatever the real figure is'],
  ect: ['Coolant temperature sensor', 'it assumes a warm engine'],
  wideband: ['Wideband', 'it runs on its tables alone: nothing trims the mixture, and lean protection cannot see'],
  fuelPressure: ['Fuel pressure sensor', 'it assumes the rail holds its rated pressure, so low-pressure protection cannot see'],
  oilPressure: ['Oil pressure sensor', 'oil pressure protection cannot work'],
  maf: ['Air meter (MAF)', 'it works the air out from manifold pressure and the VE table instead, so any error in that table reaches the fuel'],
  tps: ['Throttle position sensor', 'it reads the throttle as shut'],
};

/**
 * A sensor that has failed: named with its fault code, what the ECU used instead, and the limp
 * mode that took the boost out. A pull on a dead sensor measures the fault, not the tune.
 * @param {any[]} points
 * @param {{faults: Record<string, any>, limp: any[][], label: (run: any[]) => string, imp: (base: number, run: any[]) => number}} ctx
 * @returns {any[]}
 */
function sensorEvents(points, { faults, limp, label, imp }) {
  const failed = deadSensors(faults).filter((k) => k in SENSOR_LOSS);
  return failed.map((k) => {
    const [name, does] = SENSOR_LOSS[k];
    const code = circuitCode(/** @type {any} */ (k), { volts: faults[k] === 'short' ? 0 : 5, fault: true });
    const trips = limp.length > 0 && LIMP_SENSORS.includes(k);
    return {
      type: 'sensor', severity: 3, impact: imp(30, points),
      rpmStart: points[0].rpm, rpmEnd: points[points.length - 1].rpm,
      msg: `${name} failed (${code})${trips ? `: limp mode across ${label(limp[0])}` : ''}`,
      cause: `The signal sits ${faults[k] === 'short' ? 'at ground' : 'at the 5 V supply'}, where a working sensor never does, so the ECU ignores it and ${does}.${trips ? ' With a sensor it needs gone, it also protects the engine: it holds the throttle part shut, gives up any boost and cuts fuel past its limp rev limit. That is where the power went.' : ''}`,
      fix: `Repair the sensor before you tune: on the ECU page of the engine stand, set it back to Healthy under Conditions & fault injection, clear the code, and pull again. This pull measures the fault, not the calibration.${trips ? ' Turning limp mode off would only hide it.' : ''}`,
    };
  });
}

/**
 * The log's entries for variable valve lift: a fail-safe, and a lift table that costs air.
 * @param {any[]} points @param {{hw: any, label: (run: any[]) => string, span: (run: any[]) => any, imp: (base: number, run: any[]) => number}} ctx
 * @returns {any[]}
 */
function vvelEvents(points, { hw, label, span, imp }) {
  const off = points.filter((p) => Math.abs(p.vvel - p.vvelTarget) > 1);
  if (off.length) {
    const p = off[0];
    return [{
      type: 'vvelfault', severity: 3, impact: imp(30, off), ...span(off),
      msg: `VVEL fault: the intake valves sit at ${p.vvel} °cam where the table asks for ${p.vvelTarget}`,
      cause: 'The lift motor or its shaft sensor has failed, so the lift module holds the valves at one small setting whatever the pedal asks for. The ECU also cuts fuel above 3,500 RPM, as Nissan\'s does. No table can bring the air back.',
      fix: 'On LIVE, read the fault code: P1091 is the motor\'s power supply, P1089 the control shaft position sensor. Put that part right before you change the tune.',
    }];
  }
  // What the valves gave away with the blade wide open, against the best lift and cam for that speed.
  const lost = new Map();
  let last = null;
  for (const p of points) {
    if (!(p.blade >= 99) || p.boostPsi > 0.5) continue;
    if (!last || p.rpm - last.rpm >= 400) last = { rpm: p.rpm, best: bestFillingValves({ cfg: hw.cfg, breathing: hw.veTruthByPhase }, p.rpm, p.map) };
    const pct = 100 * (1 - p.ve / last.best.ve);
    if (pct > VVEL_LOST_AIR_PCT) lost.set(p, { pct, best: last.best });
  }
  return mergeNearbyRuns(groupRuns(points, (p) => lost.has(p)), 300).map((run) => {
    const p = run.reduce((a, b) => ((lost.get(b)?.pct ?? 0) > (lost.get(a)?.pct ?? 0) ? b : a));
    const { pct, best } = lost.get(p);
    const liftOff = p.vvel - best.lift;
    const what = Math.abs(liftOff) < 3 ? 'The intake cam sits in the wrong place for this lift'
      : liftOff < 0 ? 'The valves open too little and shut too early, so the cylinder stops filling while the piston is still going down'
        : 'The valves stay open too long for this speed, so air already in the cylinder is pushed back out before they shut';
    return {
      type: 'vvel', severity: 2, impact: imp(16, run), ...span(run),
      msg: `VVEL costs air across ${label(run)}: ${Math.round(pct)}% less than these valves can take at ${p.rpm} RPM`,
      cause: `${what}. The throttle blade is wide open, so it has nothing left to add: the table asks for ${p.vvelTarget} °cam (${p.vvelLift} mm) with the intake cam at ${Math.round(p.camIn)}°.`,
      fix: `On TUNE → VVT, set VVEL valve duration near ${Math.round(best.lift)} °cam and Intake cam advance near ${Math.round(best.intakeAdvDeg)}° in the full-load rows around ${p.rpm} RPM. Then pull again and use Correct VE from logs on TUNE → AIRFLOW.`,
    };
  });
}
