/**
 * The factory full-load spark of the naturally aspirated engines (factorySpark.js says what a
 * plan is). The GM V8s but the LS1 carry GM's own table instead (COEFF.GM_STOCK_WOT_SPARK).
 *
 * Read December 2026. Forum pages were read as text: a log posted only as a picture was not seen.
 */

const MY350Z_LOG = 'my350z.com, "FYI... stock timing" and "Stock ECU timing at WOT" (Audible Mayhem): stock-ECU 350Z logged on a UTEC, average of six full-throttle runs, about 70 F; drop-in filter, plenum spacer and test pipes, year and octane not given';
const MY350Z_28 = 'my350z.com, "Cipher: Analyzing A/F and Timing thru 2nd & 3rd Gear": a VQ35 on 93 reads 28 degrees at 6513 rpm on the stock map';

/** The one stock VQ35DE log found with figures by rpm, kept at its 500 rpm points. */
const VQ35DE_LOG = {
  rpm: [2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500, 7000],
  kpa: [100],
  deg: [[23.4, 25.3, 24.3, 24.0, 21.0, 23.0, 20.7, 21.8, 26.0, 27.0]],
};

/**
 * How far that log sits under this model's best spark for the VQ35DE and the Rev-Up (0 to
 * 3500 rpm, then 2-3, 5-6, 5, 8, 7, 4 and 3.5 degrees at 4000 to 7000), smoothed, because the dips
 * at 4500 and 5500 are that engine's own. For the later VQs, whose stock spark nobody publishes.
 */
const VQ_RESERVE = { rpm: [3500, 4500, 6000, 6500, 7500], deg: [0, 5.5, 6.5, 4, 3.5] };

/** @type {Record<string, import('./factorySpark.js').FactorySpark>} */
export const FACTORY_SPARK_NA = {
  vq35de: {
    fullLoad: VQ35DE_LOG,
    confidence: 'logged',
    sources: [MY350Z_LOG, MY350Z_28],
    note: 'One car, six runs: 23-25 degrees to 4000 rpm, a dip to 21 at 4500 and 5500, 26-27 at the top. A second owner reads about 24, then 26-28 past 6000.',
  },
  'vq35de-revup': {
    fullLoad: VQ35DE_LOG,
    confidence: 'family',
    sources: [MY350Z_LOG],
    note: 'The same log: it runs to 7000 rpm, which is the Rev-Up\'s limiter, but the post does not say which 350Z it is.',
  },
  vq35hr: {
    reserve: VQ_RESERVE,
    confidence: 'estimate',
    sources: [MY350Z_LOG],
    note: 'No stock HR log with figures was found. The VQ35DE\'s logged reserve, smoothed: same maker, bore, stroke and fuel, 0.3 more compression.',
  },
  vq37vhr: {
    reserve: VQ_RESERVE,
    confidence: 'estimate',
    sources: [MY350Z_LOG],
    note: 'As the HR: EcuTek\'s 370Z guide describes the spark maps but prints none of their degrees.',
  },
  ls1: {
    fullLoad: { rpm: [2000, 3800, 4000, 4800, 5600, 6000], kpa: [100], deg: [[27.5, 27.5, 23.5, 23.5, 28, 28]] },
    confidence: 'reported',
    sources: [
      'ls1tech.com, "2000 LS1 stock tune timing drops off at peak power": high-octane table 27-28 degrees, down to 23-24 from about 3800 to 4800 rpm',
      'corvetteforum.com, "Stock timing" (2000 C5: 28 the stock maximum at full throttle) and "How much timing do stock C5\'s like" (a stock C5: about 28)',
      'ls1tech.com, "Stock Total Timing": a 2000 Z28 logs 24-27 from 4000 to 5500 rpm',
    ],
    note: 'Owners reading their own stock table and logs, not a stock file: no base-LS1 image is in the GM source.',
  },
  'hemi-392': {
    fullLoad: { rpm: [1500, 6400], kpa: [100], deg: [[15, 15]] },
    confidence: 'reported',
    sources: [
      'forum.hptuners.com, thread at post 395912: a tuner on a 2015 Scat Pack 6.4 (stock but for a larger throttle body), 93 octane, Mustang dyno: it "didn\'t seem that it wanted anything more than about 15 degs under WOT", the knock sensors taking back what was added',
    ],
    note: 'The most a tuner could keep in a near-stock car, so its maker\'s map is held there: no stock figure by rpm was found. Two plugs a cylinder burn fast, so 15 is not as late as it would be on one.',
  },
  fa20d: {
    reserve: { rpm: [2500, 3500, 7450], deg: [0, 4, 4] },
    confidence: 'estimate',
    sources: [
      'hpacademy.com, "Toyota GT86 EcuTek NA": 4 degrees added to the base map gained a 2012 car about 2 whp, which is what the last 4 degrees up to best torque are worth',
      'hpacademy.com, "Questions on AFR tuning for BRZ/GR86 during WOT": tuned full-throttle spark 22 to 26 degrees from 3500 to 6500 rpm, 24.5 at the top',
    ],
    note: 'No stock degrees were found for it.',
  },
  m156: {
    fullLoad: { rpm: [4500, 7200], kpa: [100], deg: [[24, 24]] },
    confidence: 'family',
    sources: [
      'mbworld.org, "How much timing are you guys seeing at high RPM WOT": a near-stock C 63 reads 21-24 degrees above 5000 rpm in 110 F air and no more than 24 in 70 F air',
      'mbworld.org, "How much power will 4 deg add": base files of about 18-20 degrees at the top, 24 on a header file, 28-29 the most run on pump petrol',
    ],
    note: 'The C 63\'s, the same engine held back to 451 hp, so the E 63 may have run more: the cool-air figure is used. No E 63 log was found.',
  },
};
