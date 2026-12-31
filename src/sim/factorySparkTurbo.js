/**
 * The factory full-load spark of the turbocharged engines (factorySpark.js says what a plan is).
 *
 * WHERE A LOG OF THE STOCK CAR EXISTS the plan is the log. The rows are manifold pressures at
 * which THIS MODEL runs the stock engine: it fills a little better per psi than the real ones and
 * the engine computer's torque limit trims the boost to the rating, so a stock pull here runs some psi
 * under the logged car's. A logged full-load figure therefore holds from the pressure the
 * model's stock pull runs at, and everything above it; the 100 kPa row is only there so light
 * boost keeps the timing the physics gives it.
 *
 * WHERE NO LOG WAS FOUND it is a reserve, HOT_DAY_DEG, and an ESTIMATE. Its basis: with the ECU in
 * the loop at 45 C ambient instead of 25, this model's own full-load knock limit drops 3.0-4.3
 * degrees on the B58 M1, the Golf R and the 991.2 Carrera (2500-6500 RPM), and 2.4-4.5 on fuel of
 * 87 instead of the tank's. The generator already stays 2 degrees under the knock limit
 * (FACTORY_KNOCK_MARGIN_DEG); 3 more makes 5, which a hot day spends with about a degree left, as
 * a car sold with a warranty has to. Makers do not publish the figure.
 */

/** Degrees under the generator's own table that carry a stock car through a 45 C day. ESTIMATE. */
const HOT_DAY_DEG = 3;
const reserve = (/** @type {number} */ deg) => ({ rpm: [1500, 7500], deg: [deg, deg] });
const ESTIMATED = 'ESTIMATE: no log or table of a stock one was found. 3 degrees more than the usual margin, what a 45 C day costs in this model.';

/** @type {Record<string, import('./factorySpark.js').FactorySpark>} */
export const FACTORY_SPARK_TURBO = {
  n54: {
    // Banks' 335i, stock tune, 91 octane. With charge cooling and no knock retard, cylinder 1 ran
    // 12 degrees at 3129 RPM and 10.875 at 5597, at 7.75 psi: the table itself. Warm, the same car
    // ran 7.875 at 2393 and 5.25 at 5574 with the knock control taking 1-7 degrees out.
    // The figures at 1500 and 7000, and the whole 100 kPa row, are carried on from those, an ESTIMATE:
    // low down they stay under the knock limit of the warm charge this car's small intercooler gives.
    fullLoad: { kpa: [100, 130], rpm: [1500, 2400, 3130, 5600, 7000], deg: [[14.5, 16, 21, 25, 27], [5, 8, 12, 11, 12]] },
    confidence: 'logged',
    sources: ['https://official.bankspower.com/?p=1687 (Banks Power, 2007 BMW 335i dyno test)'],
    note: 'Banks logged 12 degrees at 3129 RPM and 10.9 at 5597 on a stock 335i with cool air and no knock retard.',
  },
  'b58-m0': {
    // 17.5 degrees at 6500 RPM, full throttle, 10.5 psi: "OEM stock" in the owners' log table. Below
    // it, an ESTIMATE: the thread says timing rises with RPM through the pull, and gives no other
    // stock point.
    fullLoad: { kpa: [100, 125], rpm: [1500, 3000, 4500, 6500, 7000], deg: [[13, 23, 25, 27, 27], [2, 9.5, 14, 17.5, 18]] },
    confidence: 'logged',
    sources: ['https://f30.bimmerpost.com/forums/showthread.php?p=25202063 (B58 log review thread)'],
    note: 'Owners log 17.5 degrees at 6500 RPM on a stock B58. The rest of the curve is an estimate.',
  },
  // The same block with more boost. The M0's log is not used: at the M0's 10.5 psi the M1's own
  // knock-limited table is already near 17.5.
  'b58-m1': { reserve: reserve(HOT_DAY_DEG), confidence: 'estimate', sources: [], note: ESTIMATED },
  'ea888-gti': { reserve: reserve(HOT_DAY_DEG), confidence: 'estimate', sources: [], note: ESTIMATED },
  'ea888-r': { reserve: reserve(HOT_DAY_DEG), confidence: 'estimate', sources: [], note: ESTIMATED },
  fa20dit: { reserve: reserve(HOT_DAY_DEG), confidence: 'estimate', sources: [], note: ESTIMATED },
  ej257: {
    // PERRIN, tuning a stock 2015 STI on 92 octane: from 5000 RPM to the redline the stock timing is
    // already highly optimized, with little left to gain. No degrees given: 1 there is an ESTIMATE of
    // "little", and below it the usual reserve.
    reserve: { rpm: [1500, 4500, 5000, 7500], deg: [HOT_DAY_DEG, HOT_DAY_DEG, 1, 1] },
    confidence: 'reported',
    sources: ['https://perrin.com/blog/post/perrin-tunes-2015-sti-w-cobb-accessport'],
    note: 'PERRIN found little timing left above 5000 RPM on a stock STI. The degrees are an estimate.',
  },
  '9a2-carrera': { reserve: reserve(HOT_DAY_DEG), confidence: 'estimate', sources: [], note: ESTIMATED },
  'audi-25-tfsi': { reserve: reserve(HOT_DAY_DEG), confidence: 'estimate', sources: [], note: ESTIMATED },
  'audi-40-tfsi': { reserve: reserve(HOT_DAY_DEG), confidence: 'estimate', sources: [], note: ESTIMATED },
  m177: {
    // Its predecessor, AMG's M157 5.5 biturbo: an owner logged about 13.5 degrees at the top of the rev
    // range on pump fuel, stock tune. Taken from 6000 RPM up; below it the usual reserve is written as
    // degrees, off this model's own table (ESTIMATE).
    fullLoad: { kpa: [100, 150], rpm: [1500, 2500, 3500, 4500, 5500, 6000, 7000], deg: [[14, 14.5, 19, 20, 23, 25, 27], [-4, 2.5, 6.5, 9, 12, 13.5, 13.5]] },
    confidence: 'family',
    sources: ['https://mbworld.org/forums/w212-amg/630801-e63-biturbo-ignition-timing-advance.html (M157)'],
    note: 'An owner logged about 13.5 degrees at the top of the rev range on a stock M157, the engine before this one.',
  },
  rb26dett: {
    // An owner on SAU: a stock RB26 runs about 24 degrees at 0.9 bar. No speed is given with it, so it
    // caps the whole full-load table. HP Academy's tuner adds that the factory ignition is if anything
    // over-advanced, with the knock control pulling it back, so nothing more is held in reserve.
    fullLoad: { kpa: [100, 140], rpm: [1500, 7500], deg: [[35, 35], [24, 24]] },
    confidence: 'reported',
    sources: ['https://sau.com.au/forums/topic/440251-pick-apart-my-ign-map-rb26-tune',
      'https://www.hpacademy.com/forum/general-tuning-discussion/show/rb26-r33-nissan-manufacturer-fuelignition-map'],
    note: 'An owner puts a stock RB26 at about 24 degrees at 0.9 bar.',
  },
  '2jz-gte': {
    // The usual reserve to 5500 RPM. Past it FITTED: growing to 6 at the redline keeps the power peak
    // inside 500 RPM of the 5600 Toyota rates it at. No stock timing was found to check it on.
    reserve: { rpm: [1500, 5500, 6800], deg: [HOT_DAY_DEG, HOT_DAY_DEG, 6] },
    confidence: 'estimate', sources: [], note: `${ESTIMATED} Past 5500 RPM it is fitted to the rated power peak.`,
  },
};
