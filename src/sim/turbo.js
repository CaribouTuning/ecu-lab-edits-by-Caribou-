/**
 * The turbocharger as a machine, not as a boost slider.
 *
 * A POWER BALANCE. The compressor takes work to raise intake pressure; the turbine
 * extracts it by expanding exhaust to atmospheric. At steady state they are equal, and
 * that sets the boost the hardware can make:
 *
 *   Pc = ṁ_air · cp · T_in · (PR^((γ-1)/γ) − 1) / η_c        compressor work required
 *   Pt = ṁ_exh · cp · T_exh · (1 − PR_t^-((γ-1)/γ)) · η_t    turbine work available
 *
 * Backpressure comes first, from the turbine as a fixed-area nozzle; the expansion across
 * it sets the power available; the balance sets the boost. The player's target is a
 * CEILING enforced by the wastegate, not a promise.
 *
 * Two things this replaces, both of which a tuner feels immediately. Boost was
 * `target × spool(RPM) × throttle²` — but a turbo spools on exhaust ENERGY, so a small
 * housing at full load is already on boost at 2000 RPM and the same housing at light load
 * is not on boost at 5000. And backpressure was proportional to BOOST, when the turbine is
 * a restriction of fixed area: double the flow and it takes roughly twice the pressure.
 *
 * Compressor efficiency comes off a MAP ({@link compressorMap}), so surge and choke are
 * real limit lines rather than one `boostCeiling`. The shaft's inertia is in turboShaft.js:
 * given where the shaft is and how long there is ({@link solveInduction}'s `spool`), boost
 * climbs only as fast as the turbine's spare power spins it up. Without it the answer is the
 * steady one, of an engine held at that speed.
 *
 * STILL MISSING: the map is parametric, not digitised — one island, one surge line, one
 * choke line, not a measured field. No variable geometry, no compressor heat soak.
 */

import { BARO_KPA, GAMMA_EXP, PSI_TO_KPA, R_AIR } from './constants.js';
import { COEFF } from './coefficients.js';
import { clamp } from './math.js';
import { solveBlower } from './blower.js';
import { equivalentOpening, throttledMapKpa } from './throttle.js';
import { compressorInUse, turbineInUse } from './hardware.js';
import { exhaustSystemDropKpa } from './breathing.js';
import { compressorMap } from './compressorMap.js';
import { bladeSpeedFactor, shaftEnergyJ } from './turboShaft.js';
import { INDUCTION_REF_EXHAUST_K } from './thermo.js';

export { compressorMap };

/**
 * Pressure the turbine needs upstream of itself to pass a given exhaust flow.
 *
 * The turbine map's own shape, as the ellipse law draws it (Stodola's cone law; Eriksson's group
 * fits turbocharger maps with the same form, corrected flow = c1 sqrt(1 - PR^-c2): O. Leufven, LiU
 * dissertation 1516, 2013, section 2):
 *
 *   m sqrt(T) / (A p) = K sqrt(1 - (p_out / p)^2)
 *
 * At low flow the pressure rises with the SQUARE of the flow, so a big housing holds almost none
 * when little exhaust comes through it: that is why it spools late. At high flow the turbine
 * chokes and the pressure rises in proportion, which is what a small one costs at the top. A
 * straight line in flow (what this used to be) gave the big housing far too much pressure at 1500
 * RPM, and the housing's size hardly moved the spool.
 *
 * @param {number} exhaustFlowKgS mass flow through the turbine
 * @param {number} exhaustK exhaust temperature entering the turbine
 * @param {number} effectiveAreaM2 turbine effective flow area
 * @param {number} [baroKpa] pressure the turbine exhausts to — the day's barometer
 * @returns {number} exhaust manifold pressure, kPa
 */
export function turbineBackPressureKpa(exhaustFlowKgS, exhaustK, effectiveAreaM2, baroKpa = BARO_KPA) {
  const flowParam = (exhaustFlowKgS * Math.sqrt(Math.max(exhaustK, 1)))
    / Math.max(effectiveAreaM2, 1e-9);
  return Math.hypot(baroKpa, flowParam / COEFF.TURBINE_FLOW_CAPACITY);
}

/**
 * The most a turbine flows, choked, in the units turbo makers print it: lb/min of exhaust
 * corrected to 288 K and 101.3 kPa.
 * @param {number} effectiveAreaM2
 * @returns {number}
 */
export const turbineChokeFlowLbMin = (effectiveAreaM2) => (
  (effectiveAreaM2 * COEFF.TURBINE_FLOW_CAPACITY * BARO_KPA) / Math.sqrt(288)) / (0.45359237 / 60);

/**
 * Cylinder pressure when the exhaust valve opens at full load, kPa: what the blowdown pulse
 * starts from. A line through what the crank-angle cycle itself gives on the factory turbo
 * engines at full load (cycle.js, `evoPressurePa`): about 4.1 x manifold pressure at 1500
 * RPM, 4.6 x at 2000 and 5.5 x at 3000, levelling near 6 x as the burn runs later.
 *
 * @param {number} mapKpa
 * @param {number} rpm
 */
export function exhaustPulsePressureKpa(mapKpa, rpm) {
  return mapKpa * clamp(COEFF.EVO_PRESSURE_RATIO_AT_0 + COEFF.EVO_PRESSURE_RATIO_PER_RPM * rpm, 3.5, 6.2);
}

/**
 * The exhaust as the turbine gets it at an engine speed, K. Slow, each charge has longer to give
 * its heat to the cylinder, the port and the manifold: the crank-angle cycle's own full-throttle
 * exhaust is 85 to 105 K cooler at 1500 RPM than at 6000 (LS1 660 against 745 C, EJ257 705 against
 * 810), and the turbine has that much less to work with just where it is trying to spool. The
 * reference temperature is a peak-power one, so it holds from TURBINE_FULL_HEAT_RPM up.
 * @param {number} exhaustK the peak-power exhaust temperature @param {number} rpm
 */
export function turbineInletK(exhaustK, rpm) {
  return exhaustK - COEFF.TURBINE_INLET_DROP_K * clamp((COEFF.TURBINE_FULL_HEAT_RPM - rpm) / (COEFF.TURBINE_FULL_HEAT_RPM - 1500), 0, 1.2);
}

/**
 * Manifold pressure a blowdown pulse raises ahead of the turbine, kPa. The blowdown share of the
 * exhaust arrives in bursts of BLOWDOWN_PULSE_DEG each, one per cylinder per two turns, so the
 * flow in a burst is the mean's by 720 over the degrees they fill: 5.3 times on three cylinders,
 * 4 on four, 2 on eight. That is why a six on one open housing wakes it later than two threes on
 * a divided one. The turbine's own flow law turns it into pressure.
 * @param {{exhaustFlowKgS: number, exhaustK: number, effectiveAreaM2: number, baroKpa: number, blowdownMass: number, cylPerScroll: number}} at
 */
export function pulseManifoldKpa({ exhaustFlowKgS, exhaustK, effectiveAreaM2, baroKpa, blowdownMass, cylPerScroll }) {
  const crest = Math.max(1, (blowdownMass * 720) / (Math.max(1, cylPerScroll) * COEFF.BLOWDOWN_PULSE_DEG));
  return turbineBackPressureKpa(exhaustFlowKgS * crest, exhaustK, effectiveAreaM2, baroKpa);
}

/**
 * Boost the hardware can actually make, from the turbine/compressor power balance.
 *
 * @param {object} input
 * @param {number} input.airFlowKgS air the engine is drawing
 * @param {number} input.fuelFlowKgS fuel going in with it; exhaust is the sum of the two
 * @param {number} input.exhaustK turbine inlet temperature
 * @param {number} input.intakeK compressor inlet temperature
 * @param {number} input.empKpa exhaust manifold pressure available to expand
 * @param {{turbineEff: number, effectiveAreaM2: number}} input.turbine
 * @param {object} input.compressor a COMPRESSOR_OPTS entry, read through {@link compressorMap}
 * @param {number} [input.currentPr] pressure ratio to evaluate the map at
 * @param {number} [input.baroKpa] ambient pressure both wheels work against
 * @param {number|null} [input.rpm] engine speed, for the blowdown pulse; without it the
 *   turbine sees steady flow only
 * @param {number} [input.cylPerScroll] cylinders sharing one turbine inlet
 * @param {number} [input.wheelShare] share of the exhaust that goes through the wheel, the rest
 *   round it through the wastegate; `empKpa` is the pressure that share needs
 * @returns {{boostPsi: number, map: ReturnType<typeof compressorMap>, spareW: number}} `spareW`
 *   is the turbine's power beyond what the compressor takes at `currentPr`: what spins the shaft up
 */
export function achievableBoostPsi({
  airFlowKgS, fuelFlowKgS, exhaustK, intakeK, empKpa, turbine, compressor, currentPr = 1,
  baroKpa = BARO_KPA, rpm = null, cylPerScroll = 3, wheelShare = 1,
}) {
  // What the wastegate passes round the wheel does no work on it.
  const exhaustFlowKgS = (airFlowKgS + fuelFlowKgS) * wheelShare;
  const expansionRatio = Math.max(1, empKpa / baroKpa);
  // Work the turbine can pull out of that expansion, as if the exhaust arrived steadily.
  const steadyShare = 1 - Math.pow(expansionRatio, -GAMMA_EXP);
  // ...plus what the BLOWDOWN PULSE brings. It does not arrive steadily: when an exhaust valve
  // opens the cylinder is at several bar (the cycle gives 3.5-6 x manifold pressure,
  // `exhaustPulsePressureKpa`), and the share of the charge that escapes on that pressure goes
  // through the turbine in a short burst. A burst needs more pressure to get through the same
  // hole, so the manifold spikes, and the turbine works on the spike (Watson & Janota,
  // Turbocharging the Internal Combustion Engine, 1982, ch. 7; Heywood 1988, section 6.8).
  // How high it spikes is the housing's doing (`pulseManifoldKpa`): a small one throws the pulse
  // up near the cylinder's own pressure, a big one lets it straight through. At low speed, where
  // the mean expansion ratio is barely above one, that is most of what spins the turbine.
  let pulseShare = 0;
  if (rpm != null && COEFF.TURBINE_PULSE_RECOVERY > 0) {
    const pEvo = exhaustPulsePressureKpa(currentPr * baroKpa, rpm);
    if (pEvo > empKpa) {
      const blowdownMass = 1 - Math.pow(empKpa / pEvo, 1 / COEFF.GAMMA_BURNED);
      const pPulse = Math.min(pEvo, pulseManifoldKpa({
        exhaustFlowKgS, exhaustK, effectiveAreaM2: turbine.effectiveAreaM2, baroKpa, blowdownMass, cylPerScroll,
      }));
      const pulseExpansion = 1 - Math.pow(baroKpa / Math.max(pPulse, empKpa), GAMMA_EXP);
      pulseShare = COEFF.TURBINE_PULSE_RECOVERY * Math.min(1, COEFF.PULSE_REF_CYLINDERS / cylPerScroll) * blowdownMass * Math.max(0, pulseExpansion - steadyShare);
    }
  }
  const turbineW = exhaustFlowKgS * COEFF.CP_EXHAUST * exhaustK
    * (steadyShare + pulseShare) * turbine.turbineEff
    * bladeSpeedFactor({ boostPsi: (currentPr - 1) * baroKpa / PSI_TO_KPA, intakeK, baroKpa, jetWorkJkg: COEFF.CP_EXHAUST * exhaustK * (steadyShare + pulseShare) })
    * COEFF.TURBO_MECH_EFF;
  if (turbineW <= 0 || airFlowKgS <= 0) return { boostPsi: 0, map: compressorMap(compressor, airFlowKgS, currentPr), spareW: 0 };
  // Efficiency comes off the MAP at where this point actually sits, not from a constant.
  const map = compressorMap(compressor, airFlowKgS, currentPr);
  // Invert the compressor work equation for the pressure ratio that power buys.
  const specificWork = (turbineW * map.eff)
    / (airFlowKgS * COEFF.CP_AIR * Math.max(intakeK, 1));
  const pressureRatio = Math.pow(1 + specificWork, 1 / GAMMA_EXP);
  const compressorW = (airFlowKgS * COEFF.CP_AIR * Math.max(intakeK, 1) * (Math.pow(Math.max(1, currentPr), GAMMA_EXP) - 1)) / map.eff;
  return { boostPsi: Math.max(0, (pressureRatio - 1) * baroKpa / PSI_TO_KPA), map, spareW: turbineW - compressorW };
}

/**
 * Solves the manifold and exhaust state for one operating point, turbo included.
 *
 * Boost, airflow and backpressure are mutually dependent. The boost that settles is the
 * highest pressure the turbine can hold, reached by spooling up from zero, capped by the
 * wastegate — see the note on the march below.
 *
 * @param {object} input
 * @param {number} input.rpm engine speed
 * @param {number} input.loadKpa commanded load (throttle), kPa
 * @param {boolean} input.turboOn
 * @param {number} input.boostTargetPsi what the boost controller is asking for
 * @param {object} input.turbine
 * @param {object} input.compressor
 * @param {(mapKpa: number) => number} input.veAt true cylinder filling at a given MAP
 * @param {import('./engine.js').DerivedEngine} input.derived
 * @param {(boostPsi: number) => number} input.intakeKAt charge temperature at a boost level
 * @param {number} input.lambda delivered lambda, for exhaust mass and temperature
 * @param {number} input.exhaustK turbine inlet temperature
 * @param {number} [input.baroKpa] the day's barometric pressure. At altitude a wide-open
 *   throttle only reaches the barometer, and the turbo has to make its pressure ratio
 *   from there
 * @param {object} [input.blower] a BLOWER_OPTS entry: a supercharger instead of a turbo.
 *   Its boost comes from its own physics (src/sim/blower.js) and the target is ignored —
 *   a supercharger has no wastegate; the pulley sets its boost
 * @param {number} [input.blowerRatio] crank pulley ÷ blower pulley
 * @param {(boostPsi: number, isenEff: number) => number} [input.intakeKAtEff] charge
 *   temperature at a boost level for a compressor of the given efficiency
 * @param {{boreM: number, coldAirIntake?: boolean}|null} [input.throttle] the throttle body.
 *   Given, `loadKpa` is the throttle OPENING (as a share of 101.3) and the manifold pressure
 *   it holds is solved from the plate's flow against the engine's draw (throttle.js); left
 *   out, `loadKpa` is the throttled manifold pressure itself, already solved by the caller
 * @param {{pipeDiaIn?: number, mods?: object}|null} [input.exhaust] the exhaust pipe and its
 *   bolt-ons, for the backpressure a naturally aspirated engine meets (breathing.js)
 * @param {boolean} [input.targetIsFinal] the boost controller has already turned the
 *   driver's request into a wastegate ceiling, so the stock throttle² scaling below must
 *   not be applied a second time
 * @param {{boostPsi: number, dtS: number}|null} [input.spool] the shaft: the boost it was
 *   turning at and the time since. Boost then climbs no further than the turbine's spare power
 *   can spin it (turboShaft.js). Left out, the engine is held here until boost settles
 * @returns {{mapKpa: number, boostPsi: number, empKpa: number, throttleFrac: number,
 *   spool: number, boostShortfallPsi: number, compressorEff: number, surge: boolean, surgeLimited?: boolean, spooling?: boolean,
 *   choke: boolean, mapMargin: number, blower?: ReturnType<typeof solveBlower>}}
 */
export function solveInduction({
  rpm, loadKpa, turboOn, boostTargetPsi, turbine: turbinesFitted, compressor: compressorsFitted,
  veAt, derived, intakeKAt, lambda, exhaustK: fullSpeedExhaustK, baroKpa = BARO_KPA, targetIsFinal = false,
  blower = null, blowerRatio = 1, intakeKAtEff = null, throttle = null, exhaust = null, spool = null,
}) {
  const throttleFrac = clamp(loadKpa / BARO_KPA, 0, 1);
  const exhaustK = turboOn ? turbineInletK(fullSpeedExhaustK, rpm) : fullSpeedExhaustK;
  // Sequential turbos: what the exhaust and the air go through at this speed.
  const turbine = turbineInUse(turbinesFitted, rpm);
  const compressor = compressorInUse(compressorsFitted, rpm);
  // With the throttle body given, the opening's manifold pressure is solved from the plate's
  // flow against what the engine draws at this speed (throttle.js), upstream of any
  // compressor.
  const sweptPerCylM3 = (derived.displacementL / derived.cyl) / 1000;
  const throttledKpa = throttle
    ? throttledMapKpa({
      throttleFrac: equivalentOpening(throttleFrac, derived), boreM: throttle.boreM, coldAirIntake: !!throttle.coldAirIntake, baroKpa, inletK: intakeKAt(0),
      engineFlowAt: (m) => (veAt(m) / 100) * sweptPerCylM3 * ((m * 1000) / (R_AIR * intakeKAt(0))) * derived.cyl * (rpm / 120),
    })
    : baroKpa === BARO_KPA ? Math.min(loadKpa, BARO_KPA) : throttleFrac * baroKpa;
  /** The exhaust system's backpressure at an air flow, for an engine with no turbine. */
  const naEmpKpa = (airFlowKgS) => baroKpa + exhaustSystemDropKpa({
    flowKgS: airFlowKgS * (1 + 1 / COEFF.EXHAUST_STOICH_REF), exhaustK: exhaustK - COEFF.EXHAUST_PIPE_COOLING_K,
    pipeDiaIn: exhaust?.pipeDiaIn ?? 3.0, mods: exhaust?.mods ?? {}, baroKpa,
  });
  // The throttle plate still gates a turbo engine: closed throttle means no flow to
  // compress, whatever the turbine could theoretically do.
  const target = turboOn
    ? Math.max(0, boostTargetPsi) * (targetIsFinal ? 1 : Math.pow(throttleFrac, 2)) : 0;

  /** Air the engine swallows at a manifold pressure and charge temperature, kg/s. */
  const airFlowAtK = (mapKpa, chargeK) => {
    const sweptM3 = (derived.displacementL / derived.cyl) / 1000;
    const densityKgM3 = (mapKpa * 1000) / (R_AIR * chargeK);
    const perCycleKg = (veAt(mapKpa) / 100) * sweptM3 * densityKgM3;
    return perCycleKg * derived.cyl * (rpm / 2) / 60;
  };
  const airFlowAt = (mapKpa, boostPsi) => airFlowAtK(mapKpa, intakeKAt(boostPsi));

  // A supercharger: its boost is its own physics, not a balance with a turbine.
  if (blower && !turboOn) {
    const chargeKFor = (b, eta) => (intakeKAtEff ? intakeKAtEff(b, eta) : intakeKAt(b));
    const sc = solveBlower({
      blower, driveRatio: blowerRatio, rpm, throttledKpa, baroKpa,
      inletK: intakeKAt(0),
      engineFlowAt: (mapKpa, b, eta) => airFlowAtK(mapKpa, chargeKFor(b, eta)),
    });
    const mapKpa = throttledKpa + sc.boostPsi * PSI_TO_KPA;
    const airFlowKgS = airFlowAtK(mapKpa, chargeKFor(sc.boostPsi, sc.eta));
    return {
      mapKpa,
      boostPsi: sc.boostPsi,
      empKpa: naEmpKpa(airFlowKgS),
      throttleFrac,
      spool: 1,
      boostShortfallPsi: 0,
      compressorEff: sc.eta,
      surge: sc.surge,
      choke: sc.choke,
      mapMargin: sc.margin,
      blower: sc,
    };
  }

  // One turn of the loop at an assumed boost: the air that pressure pushes in, the
  // backpressure that flow meets at the turbine, and the boost the turbine could then hold.
  const stateAt = (boostPsi, wheelShare = 1) => {
    const mapKpa = throttledKpa + boostPsi * PSI_TO_KPA;
    const airFlowKgS = airFlowAt(mapKpa, boostPsi);
    if (!turboOn) {
      return { mapKpa, empKpa: naEmpKpa(airFlowKgS), canMake: 0, map: compressorMap(compressor, 0, 1) };
    }
    // The charge leaves the compressor as hot as the map's efficiency at this flow says
    // (T2 = T1 [1 + (PR^((γ-1)/γ) - 1) / η], Watson & Janota ch. 3; Heywood eq. 6.33), so
    // the flow and the efficiency are found together: a few passes settle them.
    let flowKgS = airFlowKgS;
    if (intakeKAtEff && boostPsi > 0) {
      for (let i = 0; i < COEFF.COMPRESSOR_EFF_PASSES; i += 1) {
        const eff = compressorMap(compressor, flowKgS, mapKpa / baroKpa).eff;
        flowKgS = airFlowAtK(mapKpa, intakeKAtEff(boostPsi, eff));
      }
    }
    const fuelKgS = flowKgS / Math.max(1, lambda * COEFF.EXHAUST_STOICH_REF);
    const empKpa = turbineBackPressureKpa((flowKgS + fuelKgS) * wheelShare, exhaustK, turbine.effectiveAreaM2, baroKpa);
    // The compressor's work is priced on the air it takes in (its inlet, before any heat of
    // compression or intercooling): W = cp T1 (PR^((γ-1)/γ) - 1) / η.
    const solved = achievableBoostPsi({
      airFlowKgS: flowKgS, fuelFlowKgS: fuelKgS, exhaustK, intakeK: intakeKAt(0),
      empKpa, turbine, compressor, currentPr: mapKpa / baroKpa, baroKpa, rpm, wheelShare,
      cylPerScroll: derived.cyl / ((turbine.count ?? 1) * (compressor.scrolls ?? 1)),
    });
    // CHOKE IS A MASS FLOW LIMIT, not merely an efficiency penalty. Once the inducer is
    // at Mach 1 no more air goes through it at any shaft speed, so a boost that would
    // push more than that flow through the compressor cannot be held.
    const chokeCap = flowKgS > compressor.chokeFlowKgS
      ? boostPsi * (compressor.chokeFlowKgS / flowKgS)
      : Infinity;
    // SURGE IS A LIMIT TOO, on the other side. Past the line the flow breaks away and runs
    // back out of the wheel, so the pressure that needed it is not held: boost stops there,
    // however much power the turbine has to spare.
    return { mapKpa, empKpa, canMake: solved.map.surge ? 0 : Math.min(solved.boostPsi, chokeCap), map: solved.map, spareW: solved.spareW };
  };

  // THE TURBO SPOOLS UP FROM BELOW. Boost builds from nothing, and it keeps building for
  // as long as the turbine can hold the pressure it has reached; it stops at the first
  // pressure it cannot hold, or at the wastegate ceiling, whichever comes first. So the
  // answer is found the same way: march up from zero while the turbine can sustain it,
  // then close in on the edge.
  //
  // Starting at the target and relaxing down is not what a turbo does, and it does not
  // converge: past the surge line the turbine's answer collapses, so starting high drops
  // the solve into surge, where it cycles between two or three values however many
  // passes it is given. The result then depends on how much boost was asked for even
  // when none of it can be made (a top-down solve asked for 16 psi at 1900 RPM gave 2.9
  // psi where asking for 5 gave 4.2). Marching from below is monotone by construction:
  // asking for more never gives less.
  let boostPsi = 0;
  let surgeLimited = false;
  let spooling = false;
  if (target > 0) {
    const step = COEFF.INDUCTION_SPOOL_STEP_PSI;
    let failed = null;
    // THE SHAFT TAKES TIME. Past the boost it was already turning at, each step up is energy the
    // turbine's spare power has to put into it, and the climb stops where the time runs out.
    const from = spool ? Math.max(0, spool.boostPsi) : Infinity;
    let timeLeftS = spool ? spool.dtS : 0;
    const energyAt = (b) => shaftEnergyJ(turbine, b, intakeKAt(0), baroKpa);
    let spareBelowW = from < target ? stateAt(0).spareW : 0;
    for (let b = Math.min(step, target); ; b = Math.min(b + step, target)) {
      const here = stateAt(b);
      if (here.canMake >= b) {
        if (b > from) {
          const start = Math.max(boostPsi, from);
          const spareW = (spareBelowW + here.spareW) / 2;
          const needS = (energyAt(b) - energyAt(start)) / Math.max(spareW, 1e-3);
          if (needS > timeLeftS) {
            boostPsi = start + (b - start) * (timeLeftS / needS);
            spooling = true;
            break;
          }
          timeLeftS -= needS;
        }
        spareBelowW = here.spareW;
        boostPsi = b;
        if (b >= target) break;
      } else {
        failed = b;
        break;
      }
    }
    if (failed !== null) {
      let lo = boostPsi;
      let hi = failed;
      for (let i = 0; i < COEFF.INDUCTION_EDGE_PASSES; i += 1) {
        const mid = (lo + hi) / 2;
        if (stateAt(mid).canMake >= mid) lo = mid; else hi = mid;
      }
      // The last of the climb, to the edge, on the spare power there was below it.
      if (lo > Math.max(from, boostPsi)) {
        const start = Math.max(boostPsi, from);
        const needS = (energyAt(lo) - energyAt(start)) / Math.max(spareBelowW, 1e-3);
        if (needS > timeLeftS) { lo = start + (lo - start) * (timeLeftS / needS); spooling = true; }
      }
      boostPsi = lo;
      surgeLimited = !spooling && !!stateAt(hi).map.surge;
    }
  }
  const settled = stateAt(boostPsi);
  const mapKpa = settled.mapKpa;
  let empKpa = settled.empKpa;
  const mapState = settled.map;

  // THE WASTEGATE holds boost by sending exhaust round the wheel until the shaft balances: what is
  // left through the turbine makes just the power the compressor takes at the target. The manifold
  // sits at the pressure that share needs, so a turbine with power to spare costs the engine less
  // backpressure (Watson & Janota ch. 4). The gate is a hole of its own size, so it can only take so
  // much: wide open, the wheel still passes its area's share. (Where that is more than the target
  // needs a real turbo creeps past its boost; that is not modelled, only the backpressure.) A turbine that cannot reach the target has its gate shut
  // and passes every gram.
  if (turboOn && target > 0 && boostPsi >= target - 1e-6 && settled.canMake > boostPsi) {
    let lo = 1 / (1 + COEFF.WASTEGATE_AREA_SHARE); let hi = 1;
    for (let i = 0; i < COEFF.INDUCTION_EDGE_PASSES; i += 1) {
      const mid = (lo + hi) / 2;
      if (stateAt(boostPsi, mid).canMake >= boostPsi) hi = mid; else lo = mid;
    }
    empKpa = stateAt(boostPsi, hi).empKpa;
  }

  return {
    mapKpa,
    boostPsi,
    empKpa,
    throttleFrac,
    // Kept for display continuity: how much of the requested boost is actually present.
    spool: target > 0 ? clamp(boostPsi / target, 0, 1) : 0,
    boostShortfallPsi: Math.max(0, target - boostPsi),
    // Where the compressor ended up on its own map. Surge and choke are real limits now,
    // not a single `boostCeiling` standing in for both.
    compressorEff: mapState.eff,
    surge: mapState.surge,
    // Boost stopped at the surge line, short of what was asked for.
    surgeLimited,
    // Boost still climbing: the shaft had no more time (`spool`).
    ...(spooling ? { spooling } : {}),
    choke: mapState.choke,
    mapMargin: mapState.margin,
  };
}

/**
 * The induction state that puts a turbo engine's manifold at a given pressure, below what
 * full throttle makes at this speed: the throttle opening that gets there, found the way
 * the dyno and LIVE get there (`solveInduction`), and the compressor pressure and exhaust
 * backpressure that come with it. A spooled turbo at part throttle still compresses, and
 * heats, the air upstream of the plate, so a spark cell cannot be judged as if it were
 * drawn straight from ambient. At the pressure full throttle tops out at, the full-throttle
 * state; above it, null, and the caller's own rule applies.
 *
 * @param {object} input
 * @param {number} input.rpm
 * @param {number} input.mapKpa the manifold pressure to reach, kPa
 * @param {number} input.boostTargetPsi the boost curve's target at this speed
 * @param {object} input.turbine
 * @param {object} input.compressor
 * @param {(mapKpa: number) => number} input.veAt
 * @param {import('./engine.js').DerivedEngine} input.derived
 * @param {(boostPsi: number) => number} input.intakeKAt
 * @param {(boostPsi: number, isenEff: number) => number} [input.intakeKAtEff] the charge at a
 *   compressor efficiency, so the state is the one the dyno solves (its map's efficiency)
 * @returns {{boostPsi: number, empKpa: number, compressorEff: number}|null}
 */
/**
 * The induction state at full throttle at this speed: the highest manifold pressure the turbo
 * reaches here, with its boost, backpressure and the compressor's efficiency there.
 * @param {Omit<Parameters<typeof inductionAtMap>[0], 'mapKpa'>} input
 * @returns {{mapKpa: number, boostPsi: number, empKpa: number, compressorEff: number}}
 */
export function inductionAtFullThrottle({ rpm, boostTargetPsi, turbine, compressor, veAt, derived, intakeKAt, intakeKAtEff = null }) {
  const s = solveInduction({
    rpm, loadKpa: BARO_KPA, turboOn: true, boostTargetPsi, turbine, compressor, veAt, derived, intakeKAt, intakeKAtEff,
    lambda: 1, exhaustK: INDUCTION_REF_EXHAUST_K,
  });
  return { mapKpa: s.mapKpa, boostPsi: s.boostPsi, empKpa: s.empKpa, compressorEff: s.compressorEff };
}

/** How close to the full-throttle pressure counts as full throttle, kPa. */
const INDUCTION_MATCH_KPA = 0.5;

export function inductionAtMap({ rpm, mapKpa, boostTargetPsi, turbine, compressor, veAt, derived, intakeKAt, intakeKAtEff = null }) {
  const at = (loadKpa) => solveInduction({
    rpm, loadKpa, turboOn: true, boostTargetPsi, turbine, compressor, veAt, derived, intakeKAt, intakeKAtEff,
    lambda: 1, exhaustK: INDUCTION_REF_EXHAUST_K,
  });
  const full = inductionAtFullThrottle({ rpm, boostTargetPsi, turbine, compressor, veAt, derived, intakeKAt, intakeKAtEff });
  // The pressure full throttle tops out at is reached there, with that state's own
  // backpressure; above it, nothing reaches it.
  if (mapKpa > full.mapKpa + INDUCTION_MATCH_KPA) return null;
  if (mapKpa >= full.mapKpa - INDUCTION_MATCH_KPA) return { boostPsi: full.boostPsi, empKpa: full.empKpa, compressorEff: full.compressorEff };
  let lo = 0;
  let hi = BARO_KPA;
  for (let i = 0; i < 20; i += 1) {
    const mid = (lo + hi) / 2;
    if (at(mid).mapKpa < mapKpa) lo = mid; else hi = mid;
  }
  const s = at((lo + hi) / 2);
  return { boostPsi: s.boostPsi, empKpa: s.empKpa, compressorEff: s.compressorEff };
}
