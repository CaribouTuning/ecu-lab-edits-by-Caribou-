/**
 * The factory fuel strategy: what each engine's own calibration asks the mixture to be, at
 * every speed and load.
 */

import { interp1 } from './math.js';

/**
 * @typedef {object} FuelStrategy
 * @property {boolean} [turbo] the plan is for a turbo engine (boost-relative pressures)
 * @property {[number, number][]} wot full-load lambda target against rpm, [rpm, lambda]
 * @property {number} enrichFromKpa closed-loop lambda 1 at or below this manifold pressure
 *   (naturally aspirated) or, for a turbo engine, this much boost in kPa above barometric
 * @property {number} enrichFullKpa the full-load target is reached here (same convention)
 * @property {FuelStrategy} [offBoost] a turbo plan's targets up to barometric pressure, as a
 *   naturally aspirated plan: full-throttle enrichment before the turbo makes boost, which the
 *   boost ramp then starts from
 * @property {'validated'|'logged'|'reported'|'family'} confidence
 * @property {string[]} sources
 * @property {string} note
 */

const UPREV = 'UpRev LLC, Nissan Tuning Guide, Rev 8, Feb 2022, p. 9 (Fuel Targets: load (BFS) by rpm; any cell other than 14.7 runs open loop)';
const ECUTEK_370Z = 'EcuTek, 370Z ProECU Tuning Guide (stock injectors 370 cc, 84% duty at 7600 rpm, 12.2:1)';
const HPT_PE = 'HP Tuners, VCM Editor help: GM > Engine > Fuel Control > Power Enrich (PE enabled by TPS/MAP/rpm; commanded AFR = stoich / PE equivalence ratio, by rpm)';
/** @param {string} v @param {number} n */
const GM_STOCK = (v, n) => `Stock GM P01/P59 calibrations (${n} ${v} ${n === 1 ? 'image' : 'images'}) from BoredTruckOwner/LS_Based_Engine_Repository (rev aab180f), read through TunerPro definitions matched by each image's own OS number: median Power Enrichment lambda by rpm (ECU Lab Pro, data/calibrations/gm-benchmark.json; docs/CALIBRATION-DATA.md)`;
const MY350Z_AFR = 'my350z.com, "What is normal Air Fuel ratio?", "Perfect N/A Air/Fuel", "My adventures in tuning the vq35de": stock VQ35 WOT about 12.0-12.5, rich up top; tuners lean it toward 12.8-13.2';
const REVUP_AFR = 'my350z.com, "Baseline dyno 06 Z": a 2006 car on the dyno starts about 13, falls to 11, comes back to 12.5 and ends at 11.5';
const TS_AFR = 'my350z.com, "ECU reflash: TS says 350Zs run rich, AAM says lean": Technosquare measured 10.5:1 near the limiter on stock cars and wrote 12.5; another tuner disagreed';
const FA20_AFR = 'hpacademy.com, "Questions on AFR tuning for BRZ/GR86 during WOT": factory full-throttle target 12.2-11.9, logged about 11.5';
const FA20_ECUTEK = 'EcuTek, BRZ/FR-S/GT86 ProECU Tuning Guide: open-loop mixtures as rich as 10.5:1 depending on the model';
const M156_AFR = 'mbworld.org, "AFR and timing advance figures": three C 63 owners (two 2012 cars and a 507 Edition) read 13.1-13.5 at full throttle to redline';
const JB4_N54 = 'BMW Tuning, "BMW N54 Ultimate Data Logging Guide" (JB4): healthy N54 lambda about 11.5-12 AFR under heavy load and high rpm';
const COBB_N54 = 'COBB Tuning, BMW N54 Tuning Guide: lambda targets are closed-loop targets on two wideband sensors';
const B58_LOGS = 'Bimmerpost, "B58 Log Review Thread" and "Ultimate b58/b48 jb4 guide": stock B58 targets lambda 1 in most situations, low to mid 14s at WOT, into the 13s at high rpm or with heat';
const HPA_B58 = 'HP Academy forum, "MAF Scaling on B58 Engine (BootMod3)": stock B58 stays in closed loop on its wideband at all loads';
const STRATIFIED = 'Stratified Auto, "Does a leaner Air-Fuel Ratio result in more power on the MK7 GTI?": stock EA888 gen 3 commands 14.7 for most of a WOT pull, tapering to the mid 13s by redline';
const ZACK_HEMI = 'ZackTuned, "The Ultimate Guide to Remote Tuning Modern HEMI": naturally aspirated HEMIs have no wideband; WOT fuel is modelled (open loop)';
const SRT_FORUM = 'CherokeeSRT8 forum, "6.4 Hemi best Hp / TRQ AFR": 6.4 HEMI WOT reported about 11.8-12.5';
const NASIOC_STI = 'NASIOC, "PDXTuning Tuned 2008 STI": a 2008 STI on its stock ECU with a UTEC piggyback logged about 9.9 AFR to redline';
const IWSTI_AFR = 'IWSTI forum, "Air to fuel ratio range" and "What is the proper Air Fuel Ratio": factory STI tunes run in the 10s under boost, 10.5-12 above 3000 rpm';
const RB26_AFR = 'hybridz.org, "Stock RB26DETT air fuel ratio" (mid to high 10s on the stock ECU, MoTeC wideband) and a stock R33 at 12 psi on 10.7-11.0 at the top';
const JZ_AFR = 'clublexus.com and supramania.com wideband threads: a stock Supra Turbo at 12 psi reads 11-11.3 at full throttle';

/**
 * Port-injected, naturally aspirated: closed loop up to the ECU's open-loop threshold
 * (85 kPa, `OPEN_LOOP_KPA` / the calibration's `openLoopKpa`, where the simulated ECU stops
 * trimming to the oxygen sensors and runs this table), full enrichment by 97.
 */
const NA_PORT = { enrichFromKpa: 85, enrichFullKpa: 97 };

/**
 * The EJ257 STI: port injection on 8.2:1 and 15 psi, which Subaru's factory map holds off knock
 * as much with fuel as with spark: owners report the factory map in the 10s under boost against
 * the 11.5-12 a tuner writes. Held at lambda 0.77 (11.3) from 3500 rpm, inside the 10.5-12
 * reported and the band a production turbo calibration runs at full load (lambda 0.76 and up,
 * tests/benchmark.test.js); the 9.9
 * logged on NASIOC was on a piggyback (UTEC) and is not taken as the factory's.
 * @type {FuelStrategy}
 */
const EJ257_STI = {
  turbo: true, enrichFromKpa: 0, enrichFullKpa: 30,
  wot: [[1500, 0.8], [2000, 0.79], [2500, 0.78], [3500, 0.77], [7000, 0.77]],
  offBoost: {
    ...NA_PORT, wot: [[1000, 0.88], [3000, 0.86], [5000, 0.84], [7000, 0.82]],
    confidence: 'family', sources: [UPREV, HPT_PE], note: 'Off boost: a port-injected engine\'s usual full-throttle enrichment.',
  },
  confidence: 'reported',
  sources: [NASIOC_STI, IWSTI_AFR],
  note: 'Reported, not read from a stock map: about 11.8 once it makes boost, 11.5 by 2500 rpm and 11.3 from 3500.',
};

/** @type {Record<string, FuelStrategy>} */
export const FACTORY_FUEL = {
  vq35de: {
    ...NA_PORT,
    wot: [[1000, 0.88], [3000, 0.87], [5000, 0.85], [6000, 0.82], [7000, 0.785]],
    confidence: 'family',
    sources: [UPREV, MY350Z_AFR, TS_AFR],
    note: 'The Rev-Up\'s, the same engine family on the same ECU: tuners disagree about stock 2003-2005 cars, and none posted figures by rpm.',
  },
  'vq35de-revup': {
    ...NA_PORT,
    wot: [[1000, 0.88], [3000, 0.87], [5000, 0.85], [6000, 0.82], [7000, 0.785]],
    confidence: 'reported',
    sources: [UPREV, MY350Z_AFR, REVUP_AFR],
    note: 'Closed loop at 14.7 through cruise; full throttle about 12.8 at low speed going to about 11.5 at the 7000 limit, the rich top end owners log on stock cars.',
  },
  vq35hr: {
    ...NA_PORT,
    wot: [[1000, 0.88], [3000, 0.87], [5000, 0.86], [7500, 0.835]],
    confidence: 'reported',
    sources: [UPREV, MY350Z_AFR],
    note: 'The VQ35\'s usual strategy taken to the HR\'s 7500 limit: 12.3:1 at the top, the middle of the 12.0-12.5 owners log on stock VQ35s. No stock HR log with figures was found.',
  },
  vq37vhr: {
    ...NA_PORT,
    wot: [[1000, 0.88], [3000, 0.87], [5000, 0.86], [7500, 0.83]],
    confidence: 'reported',
    sources: [ECUTEK_370Z, UPREV],
    note: 'The HR\'s strategy, taken to the 12.2:1 EcuTek logs at 7600 on a 370Z on its stock injectors. EcuTek\'s guide does not print the factory fuel table itself.',
  },
  n54: {
    turbo: true,
    enrichFromKpa: 0, enrichFullKpa: 30,
    wot: [[1500, 0.86], [3000, 0.81], [5000, 0.79], [7000, 0.78]],
    confidence: 'reported',
    sources: [COBB_N54, JB4_N54],
    note: 'Lambda 1 off boost; rich by about 4 psi of boost (its stock boost tapers to 5-6 psi by redline), about 11.5-11.9 AFR at high rpm.',
  },
  'b58-m0': {
    turbo: true,
    enrichFromKpa: 0, enrichFullKpa: 80,
    wot: [[1000, 1.0], [4500, 1.0], [5500, 0.96], [7000, 0.9]],
    confidence: 'logged',
    sources: [B58_LOGS, HPA_B58],
    note: 'Lambda 1 through most of a full-throttle pull, richening toward 13.2 AFR near redline.',
  },
  'b58-m1': {
    turbo: true,
    enrichFromKpa: 0, enrichFullKpa: 80,
    wot: [[1000, 1.0], [4500, 1.0], [5500, 0.96], [7000, 0.9]],
    confidence: 'logged',
    sources: [B58_LOGS, HPA_B58],
    note: 'As the B58B30M0.',
  },
  'ea888-gti': {
    turbo: true,
    enrichFromKpa: 0, enrichFullKpa: 80,
    wot: [[1000, 1.0], [4000, 1.0], [5500, 0.95], [6500, 0.92]],
    confidence: 'logged',
    sources: [STRATIFIED],
    note: '14.7 for most of a full-throttle pull, tapering to the mid 13s by redline.',
  },
  'ea888-r': {
    turbo: true,
    enrichFromKpa: 0, enrichFullKpa: 80,
    wot: [[1000, 1.0], [4000, 1.0], [5500, 0.95], [6500, 0.92]],
    confidence: 'family',
    sources: [STRATIFIED],
    note: 'The GTI\'s EA888 gen 3 strategy; no Golf R-specific stock log was found.',
  },
  ls1: {
    // PE enable point: GM enables PE on throttle and MAP (HP Tuners); the stock thresholds
    // were not read, so enrichment ramps in over the same 85-97 kPa as the other port engines.
    ...NA_PORT,
    wot: [[800, 0.831], [1200, 0.835], [1600, 0.839], [2000, 0.857], [2400, 0.857], [2800, 0.86], [3200, 0.86], [3600, 0.841], [4000, 0.824], [4400, 0.809], [4800, 0.807], [5200, 0.808], [5600, 0.823], [6000, 0.825]],
    confidence: 'validated',
    sources: [GM_STOCK('LS1', 1), HPT_PE],
    note: 'Power enrichment as GM shipped it: about 0.83-0.86 to 3200 rpm, richening to about 0.81 at 4400-5200.',
  },
  ls6: {
    // PE enable point: GM enables PE on throttle and MAP (HP Tuners); the stock thresholds
    // were not read, so enrichment ramps in over the same 85-97 kPa as the other port engines.
    ...NA_PORT,
    wot: [[800, 0.831], [1200, 0.835], [1600, 0.839], [2000, 0.857], [2400, 0.857], [2800, 0.86], [3200, 0.86], [3600, 0.841], [4000, 0.824], [4400, 0.809], [4800, 0.807], [5200, 0.808], [5600, 0.823], [6000, 0.825], [6400, 0.825]],
    confidence: 'validated',
    sources: [GM_STOCK('LS6', 1), HPT_PE],
    note: 'Read from the stock 2004 CTS-V calibration; the same PE schedule as the LS1 file.',
  },
  lq4: {
    // PE enable point: GM enables PE on throttle and MAP (HP Tuners); the stock thresholds
    // were not read, so enrichment ramps in over the same 85-97 kPa as the other port engines.
    ...NA_PORT,
    wot: [[800, 0.918], [1200, 0.909], [1600, 0.893], [2000, 0.877], [2400, 0.877], [2800, 0.877], [3200, 0.866], [3600, 0.855], [4000, 0.826], [4400, 0.826], [4800, 0.806], [5200, 0.8], [5600, 0.8]],
    confidence: 'validated',
    sources: [GM_STOCK('LQ4', 4), HPT_PE],
    note: 'The truck calibrations run leaner at low speed (0.92 at 800) and richen to 0.80 at the top.',
  },
  lm7: {
    // PE enable point: GM enables PE on throttle and MAP (HP Tuners); the stock thresholds
    // were not read, so enrichment ramps in over the same 85-97 kPa as the other port engines.
    ...NA_PORT,
    wot: [[800, 0.871], [1200, 0.871], [1600, 0.837], [2000, 0.837], [2400, 0.837], [2800, 0.837], [3200, 0.837], [3600, 0.803], [4000, 0.803], [4400, 0.776], [4800, 0.749], [5200, 0.769], [5600, 0.769]],
    confidence: 'validated',
    sources: [GM_STOCK('LM7', 17), HPT_PE],
    note: 'The richest of the five: 0.84 through the midrange, down to 0.75 at 4800 rpm.',
  },
  lr4: {
    // PE enable point: GM enables PE on throttle and MAP (HP Tuners); the stock thresholds
    // were not read, so enrichment ramps in over the same 85-97 kPa as the other port engines.
    ...NA_PORT,
    wot: [[800, 0.871], [1200, 0.864], [1600, 0.857], [2000, 0.85], [2400, 0.85], [2800, 0.843], [3200, 0.843], [3600, 0.83], [4000, 0.817], [4400, 0.809], [4800, 0.809], [5200, 0.809], [5600, 0.809], [6000, 0.809]],
    confidence: 'validated',
    sources: [GM_STOCK('LR4', 3), HPT_PE],
    note: '0.87 at low speed easing to 0.81 above 4400 rpm.',
  },
  'hemi-392': {
    ...NA_PORT,
    wot: [[1000, 0.88], [3000, 0.86], [5000, 0.84], [6500, 0.82]],
    confidence: 'reported',
    sources: [ZACK_HEMI, SRT_FORUM],
    note: 'Open loop at full throttle on a modelled target, about 12.6 falling to 12.1 at the top.',
  },
  fa20d: {
    ...NA_PORT,
    wot: [[1000, 0.88], [3000, 0.84], [5000, 0.82], [7450, 0.8]],
    confidence: 'reported',
    sources: [FA20_AFR, FA20_ECUTEK],
    note: 'About 12.0 through the middle and 11.8 at the top, between the factory target and what is logged against it. The post covers both generations of the car.',
  },
  m156: {
    ...NA_PORT,
    wot: [[1000, 0.9], [7200, 0.9]],
    confidence: 'family',
    sources: [M156_AFR],
    note: 'Lean for full throttle, 13.2 all the way, inside the 13.1-13.5 read: the C 63\'s, the same engine and computer. No E 63 log was found.',
  },
  ej257: EJ257_STI,
  rb26dett: {
    turbo: true, enrichFromKpa: 0, enrichFullKpa: 30,
    wot: [[1500, 0.84], [3000, 0.8], [5000, 0.77], [8000, 0.76]],
    offBoost: EJ257_STI.offBoost,
    confidence: 'reported', sources: [RB26_AFR],
    note: 'Reported, not read from a stock map: owners on the stock ECU log 10.5 to 11 at the top. Held at 11.2, the rich end of what a production turbo map runs.',
  },
  '2jz-gte': {
    turbo: true, enrichFromKpa: 0, enrichFullKpa: 30,
    wot: [[1500, 0.84], [3000, 0.8], [5000, 0.77], [6800, 0.76]],
    offBoost: EJ257_STI.offBoost,
    confidence: 'reported', sources: [JZ_AFR],
    note: 'Reported, not read from a stock map: 11 to 11.3 at full throttle on a stock Supra with a wideband.',
  },
};

/** What a calibration with no engine-specific strategy runs: a player's own engine. @type {FuelStrategy} */
const GENERIC_NA = {
  ...NA_PORT, wot: [[1000, 0.88], [3000, 0.87], [5000, 0.85], [7000, 0.83], [11000, 0.82]],
  confidence: 'family', sources: [UPREV, HPT_PE], note: 'A port-injected, naturally aspirated engine\'s usual strategy.',
};
/**
 * A port-injected turbo engine of the player's (or a turbo fitted to a naturally aspirated one).
 * Full throttle runs open loop from where the ECU leaves closed loop, as the naturally aspirated
 * plan does, and richer with boost: a speed-density turbo map enriches its full-throttle cells
 * from the atmospheric row up, since the engine passes through them at full throttle while the
 * turbo spools (GM's own power enrichment, the LS plans above, which a turbo LS keeps, commands about lambda 0.81-0.86
 * at full throttle). Lambda 1 there would leave the spool-up cells at 14.7, the leanest a full-load
 * cell can be.
 * @type {FuelStrategy}
 */
const GENERIC_TURBO = {
  turbo: true, enrichFromKpa: 0, enrichFullKpa: 30, wot: [[1500, 0.86], [3000, 0.82], [5000, 0.8], [7000, 0.79], [11000, 0.78]],
  offBoost: GENERIC_NA,
  confidence: 'family', sources: [JB4_N54, HPT_PE],
  note: 'A port-injected turbo engine\'s usual strategy: closed loop at part throttle, enriched at full throttle from the atmospheric row up, richer under boost.',
};

/**
 * The strategy for an engine: its own when it has one and still breathes the way it left
 * the factory, otherwise the usual one for how it breathes now (a turbo fitted to a
 * naturally aspirated engine is fuelled as a turbo engine, not on the factory's NA plan).
 * @param {string|null|undefined} id the factory engine's id, when it is one
 * @param {boolean} turbo
 * @returns {FuelStrategy}
 */
export function fuelStrategyFor(id, turbo) {
  const own = FACTORY_FUEL[id ?? ''];
  if (own && !!own.turbo === turbo) return own;
  // A turbo fitted to an engine with its own naturally aspirated plan keeps that plan's
  // full-throttle enrichment off boost (a turbo LS keeps GM's power enrichment) and adds boost's.
  if (turbo && own && !own.turbo) return { ...GENERIC_TURBO, offBoost: own };
  return turbo ? GENERIC_TURBO : GENERIC_NA;
}

/**
 * The lambda the factory calibration asks for at a speed and manifold pressure.
 * @param {FuelStrategy} s
 * @param {number} rpm
 * @param {number} kpa manifold pressure, absolute
 * @param {boolean} turbo
 * @param {number} baroKpa
 * @returns {number}
 */
export function factoryLambda(s, rpm, kpa, turbo, baroKpa) {
  // Up to barometric pressure a plan with off-boost targets runs them; boost then ramps from
  // the atmospheric target to the boosted one, so the two meet without a step.
  if (turbo && s.offBoost) {
    const atm = factoryLambda(s.offBoost, rpm, Math.min(kpa, baroKpa), false, baroKpa);
    if (kpa <= baroKpa) return atm;
    const boosted = factoryLambda({ ...s, offBoost: undefined }, rpm, kpa, true, baroKpa);
    const full = interp1(s.wot.map((q) => q[0]), s.wot.map((q) => q[1]), rpm);
    // The boost ramp's share of the way from lambda 1 to the boosted target, applied from atm.
    const k = full === 1 ? 1 : (1 - boosted) / (1 - full);
    return atm + (Math.min(atm, full) - atm) * k;
  }
  const p = turbo ? kpa - baroKpa : kpa;
  const span = s.enrichFullKpa - s.enrichFromKpa;
  const t = p <= s.enrichFromKpa ? 0 : p >= s.enrichFullKpa ? 1 : (p - s.enrichFromKpa) / span;
  // Smoothstep, not a straight ramp: the change of slope at each end is what an ECU's
  // interpolated table cells give, not a kink.
  const k = t * t * (3 - 2 * t);
  return 1 + (interp1(s.wot.map((p) => p[0]), s.wot.map((p) => p[1]), rpm) - 1) * k;
}

/** How far a table cell's pressure may sit from the plan's own before it is read as leaner, kPa. */
const PLAN_READ_SLACK_KPA = 12;

/**
 * The leanest mixture a direct-injected engine's factory calibration asks for near a pressure, on
 * petrol's scale: its own plan's (`factoryFuelPlan`) or, without one, the usual turbo plan's. A B58
 * runs 14.7:1 on boost because BMW built and mapped it to; being direct-injected is not enough.
 * @param {string|null|undefined} planId
 * @param {number} rpm
 * @param {number} kpa manifold pressure, absolute
 * @param {number} baroKpa
 * @returns {number} AFR
 */
export function factoryLeanestAfr(planId, rpm, kpa, baroKpa) {
  const plan = FACTORY_FUEL[planId ?? ''] ?? GENERIC_TURBO;
  return 14.7 * factoryLambda(plan, rpm, kpa - PLAN_READ_SLACK_KPA, !!plan.turbo, baroKpa);
}
