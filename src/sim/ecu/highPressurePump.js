/**
 * The high-pressure side of a direct-injected engine: the pump a camshaft drives, the rail it
 * fills, and how long an injector may spray into the cylinder.
 *
 * The pump in the tank only lifts fuel to the engine at a few bar. A plunger pump worked by lobes
 * on a cam raises it to 100-350 bar. It moves so much fuel per turn of the cam and no more, and
 * the engine needs the same fuel per turn of the cam (one cycle) however fast it spins, so
 * the two race at every speed: the wall is where the cylinders are fullest, at peak torque, and it
 * is a little nearer at low speed, where the plunger leaks longer per stroke. That is why a tuner
 * meets it in the midrange, on ethanol or a bigger turbo, long before the injectors are out of
 * time at the redline.
 *
 * The ECU reads the rail's own sensor. While the pump keeps up, a spill valve holds the rail on its
 * target. Once it cannot, the pressure falls; the ECU holds the injectors open longer to make up
 * for it, until they run out of crank angle, and there the mixture goes lean. The rail settles
 * where what the injectors pass is what the pump delivers.
 *
 * Nothing here is a power figure. The model's `cc` rating of a direct injector is its flow with the
 * rail at its full-load pressure; everything below works as a share of that.
 */

import { clamp } from '../math.js';

/**
 * What a fuel gives up in volume when it is squeezed: gasoline's bulk modulus, bar. ESTIMATE:
 * handbook values run about 10,000-13,000 bar cold and fall as it warms; taken for a hot pump.
 */
export const FUEL_BULK_MODULUS_BAR = 11000;
/** Fuel left in the pump at the top of its stroke, as strokes' worth, squeezed every time and
 * never delivered. ESTIMATE. */
const PUMP_DEAD_VOLUME = 2;
/** Fuel that slips back while the inlet valve shuts, share of a stroke. ESTIMATE. */
const PUMP_VALVE_LOSS = 0.03;
/**
 * Leak past the plunger, share of a stroke per bar at one cam rpm: it follows pressure and time.
 * ESTIMATE, set so a pump at 200 bar moves at least the 85% (HDP5) to 90% (HDP5 evo) of its
 * displacement Bosch gives as the minimum (GS-Datenblatt HDP5).
 */
const PUMP_LEAK_PER_BAR_RPM = 0.3;

/**
 * Crank angle a direct injector has at full load: from the exhaust valve's closing, near TDC, to
 * about 60 degrees before the next one, where the fuel has to be in and mixing before the spark.
 * HP Academy (webinar 157, Understanding Direct Injector Timing): about 300-320 degrees, an end of
 * injection limit of 60 BTDC, and at most about 7 ms at 7000 RPM, which is 294 degrees.
 */
export const DIRECT_WINDOW_DEG = 300;

/**
 * What a direct injector passes with its rail at full pressure, per cc/min of the rating the app
 * lists. The app's sizes are not a maker's figure for a direct injector, so this is what ties them
 * to one. A stock B58's flows about 10.4 g/s at 100 bar (Precision Raceworks sells 14.1 g/s as 35%
 * over stock and 17.3 as 66%), 1,185 cc/min at its 200 bar, on the app's 650; the later B58's
 * about 10.3 (Stanadyne: 16 g/s, 55% over stock), 1,550 cc/min at 350 bar, on the app's 850. Both
 * come to the same 1.8. ESTIMATE for every other engine.
 */
export const DIRECT_FLOW_PER_RATED_CC = 1.82;

/** Rail pressure at idle, bar: "35 bar at warm idle" (kfz-dietrich.com, VW/Audi/BMW); BMW gives the
 * N54 50-200. */
const IDLE_RAIL_BAR = 40;
/** Manifold pressure at which the target reaches its full figure, kPa: ESTIMATE. */
const RAIL_FULL_KPA = 95;
const RAIL_IDLE_KPA = 35;
/** Under this share of its target the ECU treats the rail as failing and takes load out. ESTIMATE:
 * makers do not publish theirs. */
export const RAIL_TRIP_SHARE = 0.5;
/** The rail is worth an entry in the log once it sits under this share of its target. */
export const RAIL_REPORT_SHARE = 0.92;

/**
 * @typedef {object} DirectPump
 * @property {number} ccPerRev fuel moved per turn of the cam (two of the crank) with no losses, cc,
 *   every pump on the engine together
 * @property {number} railBar the rail's full-load target, bar
 * @property {number} [flowPerCc] this engine's own `DIRECT_FLOW_PER_RATED_CC`
 * @property {string} what the pump in a few words, for BUILD
 * @property {'measured'|'part'|'estimate'} basis `measured`: bore, stroke and lobes published;
 *   `part`: worked out from a replacement's published figures; `estimate`: neither
 * @property {string} source
 */

/** Displacement per turn of the cam: plunger area x lift x lobes x pumps, cc. */
export const pumpCcPerRev = ({ boreMm, liftMm, lobes, count = 1 }) => (Math.PI / 4) * boreMm * boreMm * liftMm * lobes * count / 1000;

const NAVARDI = 'Navardi Tuned wiki, B58 fuel (plunger, stroke and lobes)';
const M034 = '034Motorsport, EA888 Gen 3 pump upgrade: stock plunger 9.92 mm, 231 cubic mm a stroke, 200 bar';

/** The pump each direct-injected factory engine left with. @type {Record<string, DirectPump>} */
export const FACTORY_DIRECT_PUMPS = {
  // Three plungers, driven with the vacuum pump off the oil pump's chain, 50-200 bar (BMW ST055
  // training manual). No displacement was found. ESTIMATE from where tuners say it ends: about 500
  // whp (bmwtuning.co), and nowhere near that on straight E85 (spoolstreet.com).
  n54: { ccPerRev: 1.15, railBar: 200, what: 'three-plunger pump', basis: 'estimate', source: 'BMW ST055; bmwtuning.co N54 fueling guide' },
  'b58-m0': { ccPerRev: pumpCcPerRev({ boreMm: 9, liftMm: 4.998, lobes: 3 }), railBar: 200, what: 'Bosch HDP5 evo, 9 mm plunger, three lobes', basis: 'measured', source: NAVARDI },
  'b58-m1': { ccPerRev: pumpCcPerRev({ boreMm: 10, liftMm: 4.998, lobes: 3 }), railBar: 350, what: 'Bosch HDP6, 10 mm plunger, three lobes', basis: 'measured', source: NAVARDI },
  // 0.231 cc a stroke; four lobes on the exhaust cam (Black Forest Industries' APR page: "four point cam lobe").
  'ea888-gti': { ccPerRev: 0.231 * 4, railBar: 200, what: 'Hitachi pump, 9.92 mm plunger, four lobes', basis: 'measured', source: M034 },
  'ea888-r': { ccPerRev: 0.231 * 4, railBar: 200, what: 'Hitachi pump, 9.92 mm plunger, four lobes', basis: 'measured', source: M034 },
  // Toyota's D-4S also sprays into the ports at full load, which this engine is not modelled with,
  // so its direct injectors are given a fifth more flow. Both figures ESTIMATES; the lobe
  // count is HP Academy's forum's.
  fa20d: { ccPerRev: 0.8, railBar: 200, flowPerCc: DIRECT_FLOW_PER_RATED_CC * 1.2, what: 'cam-driven pump, four lobes', basis: 'estimate', source: 'none found' },
  // Nostrum's replacement moves 1.57 cc a turn, 37% over stock, and is rated to 150 bar (IAG).
  fa20dit: { ccPerRev: 1.57 / 1.37, railBar: 150, what: 'cam-driven pump, about 1.15 cc a turn', basis: 'part', source: 'IAG / Nostrum FA20DIT pump: 1.57 cc/rev, 37% over stock, 150 bar' },
  // ESTIMATE: no size found. About what the 648 hp APR rates its E85 tune at would want
  // (rennlist.com), and a tuned one is said to be held by the pump in the tank first.
  '9a2-carrera': { ccPerRev: 1.5, railBar: 200, what: 'cam-driven pump', basis: 'estimate', source: 'none found' },
  // One plunger on three lobes, 250 bar, 95% of the fuel at heavy load (Audi's DAZA training
  // programme, NHTSA MC-10127901). ESTIMATE of its size: Bosch's 250-350 bar three-lobe pump.
  'audi-25-tfsi': { ccPerRev: pumpCcPerRev({ boreMm: 10, liftMm: 4.998, lobes: 3 }), railBar: 250, what: 'single-plunger pump, three lobes', basis: 'estimate', source: 'Audi DAZA training programme' },
  // Two pumps, over 2,900 psi each (Integrated Engineering), 9.98 mm plungers (034Motorsport).
  // ESTIMATE of the stroke: the same Hitachi family's on the four-cylinder.
  'audi-40-tfsi': { ccPerRev: pumpCcPerRev({ boreMm: 9.98, liftMm: 2.99, lobes: 4, count: 2 }), railBar: 200, what: 'two pumps, 9.98 mm plungers', basis: 'estimate', source: '034Motorsport and Integrated Engineering 4.0T pump kits' },
  // Two pumps: replacements come in pairs. 100-200 bar (Wikipedia, M177). ESTIMATE of the size: a
  // 12.5 mm replacement is sold as about 80% over stock, which makes the stock plunger 9.3 mm.
  m177: { ccPerRev: pumpCcPerRev({ boreMm: 9.3, liftMm: 4.998, lobes: 3, count: 2 }), railBar: 200, what: 'two pumps', basis: 'estimate', source: 'zacmotorsport.com FX-200 for the M177' },
};

/**
 * Displacement of the pump on a direct-injected engine nobody published one for (the player's own,
 * or a port engine converted), cc a turn of the cam per litre. ESTIMATE: the middle of the ones
 * above (B58 0.32 and 0.39, EA888 0.47, FA20DIT 0.57).
 */
const OWN_PUMP_CC_PER_L = 0.45;

/**
 * High-pressure pumps BUILD offers: the same pump with a bigger plunger on the same cam.
 * 38%: 034Motorsport (38.6%, EA888), Integrated Engineering (38.58%, 4.0T), Nostrum (37%, FA20DIT)
 * and RENNtech (37%, M177). 80%: Navardi's 12 mm pump for the B58 (178%), Spool's FX-200 for the
 * M177 ("roughly 80% more").
 */
export const HPFP_OPTS = [
  { id: 'stock', label: 'Stock pump', gain: 1 },
  { id: 'big', label: 'Bigger plunger (+38%)', gain: 1.38 },
  { id: 'race', label: 'Largest plunger (+80%)', gain: 1.8 },
];

/** @param {{hpfp?: string, [other: string]: any}|null|undefined} fuelSystem @returns {number} index in `HPFP_OPTS`; an older save has the stock pump */
export const hpfpIdxOf = (fuelSystem) => Math.max(0, HPFP_OPTS.findIndex((o) => o.id === fuelSystem?.hpfp));

/**
 * The high-pressure pump fitted to a build, or null on a port-injected engine.
 * @param {{engineConfig?: any, fuelSystem?: any, originPresetId?: string|null, presetId?: string|null}} build
 * @param {number} displacementL
 * @returns {DirectPump|null}
 */
export function directPumpOf(build, displacementL) {
  const cfg = build.engineConfig;
  if (cfg?.injection !== 'direct') return null;
  const own = FACTORY_DIRECT_PUMPS[build.originPresetId ?? build.presetId ?? cfg.factoryFuelPlan ?? '']
    ?? FACTORY_DIRECT_PUMPS[cfg.factoryFuelPlan ?? '']
    ?? { ccPerRev: OWN_PUMP_CC_PER_L * displacementL, railBar: 200, what: 'pump sized for this engine', basis: 'estimate', source: 'none' };
  return { ...own, ccPerRev: own.ccPerRev * HPFP_OPTS[hpfpIdxOf(build.fuelSystem)].gain };
}

/**
 * Share of its displacement a plunger pump delivers. It falls with pressure (the fuel left at the
 * top of the stroke is squeezed and springs back; more leaks past the plunger) and rises with speed
 * (less time to leak).
 * @param {number} bar rail pressure
 * @param {number} camRpm
 */
export function pumpVolumetricEff(bar, camRpm) {
  return clamp(1 - PUMP_VALVE_LOSS - (bar / FUEL_BULK_MODULUS_BAR) * (1 + PUMP_DEAD_VOLUME)
    - (PUMP_LEAK_PER_BAR_RPM * bar) / Math.max(100, camRpm), 0, 1);
}

/**
 * The rail pressure the ECU asks for, bar: low at idle, where the pump's drag and noise cost more
 * than a fine spray is worth, full from about full throttle with no boost.
 * @param {DirectPump} pump
 * @param {number} mapKpa
 */
export function railTargetBar(pump, mapKpa) {
  return IDLE_RAIL_BAR + (pump.railBar - IDLE_RAIL_BAR) * clamp((mapKpa - RAIL_IDLE_KPA) / (RAIL_FULL_KPA - RAIL_IDLE_KPA), 0, 1);
}

/**
 * The high-pressure rail at one operating point.
 *
 * @param {object} a
 * @param {DirectPump} a.pump
 * @param {number} a.rpm crank speed
 * @param {number} a.mapKpa
 * @param {number} a.cyl cylinders spraying
 * @param {number} a.cc one injector's size as the app rates it, cc/min
 * @param {number} a.wantCc fuel one cylinder is meant to get from its direct injector this cycle, cc
 * @returns {{bar: number, targetBar: number, flowScale: number, loadPct: number, limited: boolean,
 *   maxOpenMs: number, degPerMs: number}} `flowScale`: the injectors' flow against the rail on
 *   target. `loadPct`: what is asked of the pump against what it can deliver at the target.
 *   `limited`: it cannot hold the target. `maxOpenMs`: the longest opening, in the app's own
 *   injector time (`cc` at rating); `degPerMs` turns that time into crank degrees at this pressure
 */
export function highPressureRail({ pump, rpm, mapKpa, cyl, cc, wantCc }) {
  const camRpm = rpm / 2;
  const targetBar = railTargetBar(pump, mapKpa);
  // The gas in the cylinder pushes back a little: about manifold pressure while the fuel goes in.
  const back = mapKpa / 100;
  const flowAt = (bar) => Math.sqrt(Math.max(0, bar - back) / Math.max(1, targetBar - back));
  const supplyAt = (bar) => pump.ccPerRev * pumpVolumetricEff(bar, camRpm);
  // What the app's injector passes, cc a ms of the app's time, and how long that is really open.
  const ccPerMs = cc / 60000;
  const atFull = (pump.flowPerCc ?? DIRECT_FLOW_PER_RATED_CC) * Math.sqrt(Math.max(1, targetBar - back) / Math.max(1, pump.railBar - back));
  const degPerMsAtTarget = (6 * rpm) / 1000 / atFull;
  const windowMsAtTarget = DIRECT_WINDOW_DEG / degPerMsAtTarget;
  // The fuel all the injectors pass at a pressure: what is wanted, or what the window lets through.
  const windowCc = windowMsAtTarget * ccPerMs;
  const passedAt = (bar) => cyl * Math.min(wantCc, windowCc * flowAt(bar));
  const loadPct = (passedAt(targetBar) / Math.max(1e-9, supplyAt(targetBar))) * 100;
  let bar = targetBar;
  if (loadPct > 100) {
    // Supply rises as the rail falls and what the window passes falls with it, so they cross once.
    let lo = back; let hi = targetBar;
    for (let i = 0; i < 40; i += 1) {
      const mid = (lo + hi) / 2;
      if (supplyAt(mid) >= passedAt(mid)) lo = mid; else hi = mid;
    }
    bar = lo;
  }
  const flowScale = flowAt(bar);
  // The app's injector time stays its own; at a lower rail the same time passes `flowScale` of it.
  return { bar, targetBar, flowScale: Math.max(1e-3, flowScale), loadPct, limited: loadPct > 100, maxOpenMs: windowMsAtTarget, degPerMs: degPerMsAtTarget };
}

/** A fuel with more than this share of petrol's volume to give the same lambda is an ethanol fuel. */
const ETHANOL_VOLUME = 1.05;
const PETROL_STOICH = 14.7;

/** Whether the high-pressure pump ran out at a pull point, there or before a protection acted. @param {any} p */
export const highPressureOut = (p) => !!p.hpfpLimited || p.hpTripBar != null;

/** What cures a high-pressure pump that has run out, in the words every entry uses. @param {any} hw */
export function highPressureFix(hw) {
  const bigger = hpfpIdxOf(hw.fuelSystem) < HPFP_OPTS.length - 1;
  const parts = [bigger ? 'an upgraded high-pressure pump' : null, hw.portKit ? null : 'a port injection kit, which runs off the pump in the tank and takes part of the fuel'].filter(Boolean);
  const blend = PETROL_STOICH / (hw.fuel?.stoich ?? PETROL_STOICH);
  const less = [blend > ETHANOL_VOLUME ? 'less ethanol in the tank' : null, hw.turboOn ? 'less boost there on TUNE → BOOST' : hw.blower ? 'a larger blower pulley on BUILD → INDUCTION' : 'a lower load'].filter(Boolean).join(' or ');
  if (!parts.length) return `The largest high-pressure pump and a port kit are both fitted: raise the port share there on TUNE → INJECTORS so the kit carries more, or ask for less fuel with ${less}.`;
  return `On BUILD → FUEL SYSTEM, fit ${parts.join(', or ')}. Or ask for less fuel with ${less}. A bigger pump in the tank, larger injectors and the VE table cannot fix it.`;
}

/**
 * The pull log's entry for a high-pressure pump that could not hold its rail.
 * @param {object[][]} runs points together where it ran out
 * @param {{hw: any, label: (run: any[]) => string, span: (run: any[]) => object, imp: (base: number, run: any[]) => number}} a
 */
export function highPressureEvents(runs, { hw, label, span, imp }) {
  return runs.map((run) => {
    // Where it was worst: as logged, or as it was when a protection stepped in.
    const read = (p) => (p.hpTripBar != null ? { bar: p.hpTripBar, target: p.hpTripTarget } : { bar: p.hpRail, target: p.hpTarget });
    const share = (p) => read(p).bar / Math.max(1, read(p).target);
    const peak = run.reduce((a, b) => (share(b) < share(a) ? b : a));
    const { bar, target } = read(peak);
    const asked = Math.max(...run.map((p) => p.hpTripPct ?? (p.hpfpLimited ? p.hpfpPct : 0)));
    const acted = run.some((p) => p.hpTripBar != null);
    const lean = run.some((p) => p.hpfpLimited && p.afr > p.afrCommanded * 1.03);
    // More fuel than its AFR table asks for even so: a wrong size or a wrong VE cell is what asks it.
    const over = !acted && run.every((p) => p.afr < p.afrCommanded * 0.97);
    const blend = PETROL_STOICH / (hw.fuel?.stoich ?? PETROL_STOICH);
    return {
      type: 'hprail', severity: lean || acted ? 2 : 1, impact: imp(12, run), ...span(run),
      msg: `High-pressure fuel pump out of flow across ${label(run)}: ${bar} bar in the rail at ${peak.rpm} RPM where the ECU asks for ${target}`,
      cause: `The direct injectors are fed by a pump a camshaft drives, which moves a fixed amount of fuel each turn: ${hw.directPump.ccPerRev.toFixed(2)} cc on this engine, less what leaks and compresses. ${asked > 100 ? `The engine asked it for ${asked}% of what it can deliver at the pressure the ECU wants` : 'The engine asked it for more than it can deliver at the pressure the ECU wants'}, so the rail fell${lean ? ', the injectors ran out of time to make up for it, and the mixture went lean' : ' and the ECU held the injectors open longer to make up for it'}.${acted ? ' The ECU then took load out, so the numbers logged there are after it.' : ''} It is the fuel each cylinder needs per cycle that counts, not power, so it runs out at peak torque and can recover by the redline.${blend > ETHANOL_VOLUME ? ` This fuel takes ${blend.toFixed(2)} times the volume of gasoline.` : ''} The pump in the tank is a different one.`,
      fix: over ? 'The engine is getting more fuel than its AFR table asks for, and that is what the pump cannot keep up with. Check the injector flow rate on TUNE → INJECTORS, then correct the VE table on TUNE → AIRFLOW with Correct VE from logs, and pull again before buying a pump.' : highPressureFix(hw),
    };
  });
}
