/**
 * The air meter: a hot wire (or hot film) in a housing, and the curve the ECU turns its signal
 * back into airflow with.
 *
 * The wire is held hot, and what it takes to hold it there follows King's law, V² = A + B·mⁿ:
 * steep at a trickle, flat near the top, which is why a volt at 4 V is worth far more air than a
 * volt at 1.5 V. The wire only feels the speed of the air past it, so the same sensor in a bigger
 * tube reads the same volts at more air, by the ratio of the areas. The ECU stops reading at the
 * top of its input, and air past that is air it never knows about.
 *
 * Two things live here and must not be mixed up. `fitted.table` is what the part really does.
 * `cal.airflow.mafCurve` is what the ECU was told; null means the curve of the meter the engine
 * left the factory with. A stock engine reads its own meter with its own curve, so it is exact.
 *
 * A build with no `sensorHw.maf` (a save from before the meter was modelled, and the career's
 * cars) has no meter here: `mafErrorFactor` alone describes it, as it always did, with no top end.
 */

import { gasExchangeTrace } from '../airflow.js';
import { COEFF } from '../coefficients.js';
import { BARO_KPA, PSI_TO_KPA, RHO_AIR } from '../constants.js';
import { deriveEngine } from '../engine.js';
import { PRESET_ECU_LAYOUT } from '../layouts.js';
import { clamp, curveAt } from '../math.js';
import { presetById } from '../presets.js';
import { CURVE_RPM } from '../tables.js';
import { read1 } from './ecuTables.js';

/**
 * Nissan's ECU holds its MAF curve as 64 values 80 mV apart, ending at the 5.12 V its input tops
 * out at (Nistune forum p=26017: "5.12 V" is the ceiling tuners hit, whatever the sensor could
 * still put out). Used for every volts-output meter here.
 */
const VOLT_NODES = Array.from({ length: 64 }, (_, i) => Number(((i + 1) * 0.08).toFixed(2)));
/** GM's card meters put out a frequency, 1.5 kHz at rest to 12 kHz at full scale (lt1swap.com/inj_maf.htm). */
const HZ_NODES = Array.from({ length: 61 }, (_, i) => 1500 + i * 175);

/** Bore of the 350Z's own meter tube, mm: from an ECUTek search snippet, the page was not opened. */
const NISSAN_BORE_MM = 66;
/**
 * King's law for the Nissan/Hitachi hot film in its 66 mm tube, g/s from volts. ESTIMATE, fitted
 * by hand so that it goes through: about 1.3 V at a 4 g/s idle and 1.9 V at 13 g/s (the ranges
 * Nissan's service manual gives, seen in search snippets only), and out of range near the
 * 340 whp a Vortech VQ35DE pegged its stock meter at (motoiq.com, "Supercharging the Nissan
 * VQ35DE with Vortech", opened): about 320 g/s at 5.12 V. The exponent is the usual 0.45-0.5 of
 * a wire, raised for the film and the ECU's own linearising.
 */
const HITACHI = { a: 0.16, b: 0.624, n: 0.647 };
const hitachiGps = (/** @type {number} */ v) => Math.pow(Math.max(0, v * v - HITACHI.a) / HITACHI.b, 1 / HITACHI.n);

/**
 * Bosch 0 280 218 067 hot film in its 82 mm housing, volts to kg/h. A few points of the curve
 * posted in github.com/DeeEmm/DIY-Flow-Bench discussion 138 (opened); under 1 V is air going
 * backwards.
 */
const BOSCH_KGH = [[1.0, 0], [1.5, 31.6], [1.99, 75.6], [2.5, 151.6], [2.99, 268.6], [3.5, 455.6], [4.0, 744.6], [4.49, 1163.6], [4.98, 1805.5]];

/**
 * GM's meters, g/s at 3, 6 and 12 kHz, from their own calibrations (lt1swap.com/inj_maf.htm,
 * opened). Between them the curve is a parabola in logs, an ESTIMATE of shape.
 */
const GM_GPS = {
  ls1: { part: 'GM 25179711', at: [10.43, 63.875, 439.203] },
  truck: { part: 'GM 15904068', at: [8.063, 55.016, 453.688] },
  ls6: { part: 'GM 25341604', at: [8.383, 56.398, 470.828] },
};
/** Bore of the LS6 meter, mm: "the 85 mm", as it is sold and known; no drawing was opened. */
const GM_LS6_BORE_MM = 85;

const round2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/** Flow through the Bosch part, straight lines in log flow between its points. */
function boschGps(/** @type {number} */ v) {
  const g = BOSCH_KGH.map(([, kgh]) => kgh / 3.6);
  if (v <= 1) return 0;
  const i = Math.max(1, BOSCH_KGH.findIndex(([x]) => x >= v));
  if (v >= BOSCH_KGH[BOSCH_KGH.length - 1][0]) return g[g.length - 1];
  const f = (v - BOSCH_KGH[i - 1][0]) / (BOSCH_KGH[i][0] - BOSCH_KGH[i - 1][0]);
  return g[i - 1] <= 0 ? g[i] * f : g[i - 1] * Math.pow(g[i] / g[i - 1], f);
}

function gmGps(/** @type {number[]} */ at, /** @type {number} */ hz) {
  const x = Math.log2(hz / 3000);
  const [a, b, c] = at.map(Math.log);
  const q = (c - 2 * b + a) / 2;
  return Math.exp(a + (b - a - q) * x + q * x * x);
}

/**
 * @typedef {object} AirMeter
 * @property {string} id
 * @property {string} label
 * @property {'V'|'Hz'} unit what the meter puts out
 * @property {number} full the most air it can report, g/s
 * @property {boolean} own it came in its own housing, so the intake tube around it no longer sets the bore
 * @property {import('./ecuTables.js').Curve} table signal to g/s: the part's own curve
 */

/** @type {Map<string, AirMeter>} */
const built = new Map();
/** @returns {AirMeter} */
function meter(id, label, family, scale, own) {
  const key = `${id}|${family}|${scale}`;
  let m = built.get(key);
  if (!m) {
    const x = family in GM_GPS ? HZ_NODES : VOLT_NODES;
    const f = family === 'bosch' ? boschGps : family === 'hitachi' ? hitachiGps : (hz) => gmGps(GM_GPS[family].at, hz);
    const z = x.map((v) => round2(f(v) * scale));
    m = Object.freeze({ id, label, unit: family in GM_GPS ? 'Hz' : 'V', full: z[z.length - 1], own, table: Object.freeze({ x, z }) });
    built.set(key, m);
  }
  return m;
}

/**
 * How much more air than the factory engine's own peak its meter can report. ESTIMATE: what the
 * two known ones come to, a 350Z's about 320 g/s for an engine that draws about 240, an LS1's
 * 439 for about 340. A maker leaves room for a cold day and no more, since range costs resolution.
 */
const FACTORY_HEADROOM = 1.35;
/** Charge a boosted factory engine traps for each unit of pressure ratio: what the heat its intercooler leaves costs. ESTIMATE. */
const FACTORY_BOOST_DENSITY = 0.85;

/**
 * Peak airflow a factory engine is metered for, g/s: its cylinders filled once at the outside
 * air's density, or at the boost it runs, at whichever speed that comes to most.
 * @param {number} displacementL @param {number} redline
 * @param {(rpm: number) => number} psiAt
 */
function factoryPeakGps(displacementL, redline, psiAt) {
  const at = (/** @type {number} */ rpm) => {
    const psi = psiAt(rpm);
    return displacementL * (rpm / 120) * RHO_AIR * (psi > 0 ? Math.max(1, (1 + (psi * PSI_TO_KPA) / BARO_KPA) * FACTORY_BOOST_DENSITY) : 1);
  };
  return Math.max(at(redline), ...CURVE_RPM.filter((r) => r < redline).map(at));
}

/** Factory engines with a meter whose own figures are known; the rest are sized by the rule above. */
const FACTORY_METER = {
  ls1: 'ls1', ls6: 'ls6', lq4: 'truck', lm7: 'truck', lr4: 'truck', 'vq35de': 'nissan', 'vq35de-revup': 'nissan',
  // The HR and VHR have an intake and a meter for each bank. That is general knowledge of the
  // engines, and that each is the 350Z's meter over again is an ESTIMATE: no page was opened.
  vq35hr: 'nissan-pair', vq37vhr: 'nissan-pair',
};
/** Factory engines whose electronics are Bosch's or VW's hot film type. The size is still the rule's. */
const BOSCH_ENGINES = new Set(['n54', 'b58-m0', 'b58-m1', 'ea888-gti', 'ea888-r', '9a2-carrera', 'audi-25-tfsi', 'audi-40-tfsi', 'm156', 'm177']);

/**
 * The meter the engine left the factory with.
 * @param {any} build
 * @returns {AirMeter}
 */
export function factoryMeterOf(build) {
  const id = build.originPresetId ?? build.presetId ?? '';
  const p = id ? presetById(id) : null;
  const known = p ? FACTORY_METER[id] : null;
  if (known === 'nissan') return meter('stock', 'Factory meter (Hitachi, 66 mm tube)', 'hitachi', 1, false);
  if (known === 'nissan-pair') return meter('stock', 'Factory meters (two Hitachi, one per bank)', 'hitachi', 2, false);
  if (known) return meter('stock', `Factory meter (${GM_GPS[known].part})`, known, 1, false);
  const cfg = p?.engine ?? build.engineConfig;
  const f = build.factoryInduction;
  const boost = p ? (p.induction.turboOn ? p.induction.boost : null) : f?.turboOn ? f.boostCurve : null;
  const psiAt = (/** @type {number} */ rpm) => (boost ? curveAt(boost, rpm) : p?.induction.blowerPeakPsi ?? 0);
  const want = FACTORY_HEADROOM * factoryPeakGps(deriveEngine(cfg).displacementL, cfg.redline ?? 7000, psiAt);
  const family = p && BOSCH_ENGINES.has(id) ? 'bosch' : 'hitachi';
  const full = family === 'bosch' ? BOSCH_KGH[BOSCH_KGH.length - 1][1] / 3.6 : hitachiGps(5.12);
  return meter('stock', 'Factory meter', family, Number((want / full).toFixed(3)), false);
}

/** The same sensor in a bigger tube reads by the area it sits in (Nistune forum p=22049; s4wiki.com/wiki/Mass_air_flow). */
const tube = (mm, ref) => Number(((mm / ref) ** 2).toFixed(3));
/**
 * Meters a player can fit, by what the engine takes: a volts input, a GM computer's frequency, or a
 * pair on an engine with two intakes (both read the same signal, each seeing half the air).
 */
const UPGRADES = [
  { id: 'hit76', kind: 'volts', make: () => meter('hit76', 'Nissan sensor in a 3.0 in tube', 'hitachi', tube(76.2, NISSAN_BORE_MM), true) },
  { id: 'hit89', kind: 'volts', make: () => meter('hit89', 'Nissan sensor in a 3.5 in tube', 'hitachi', tube(88.9, NISSAN_BORE_MM), true) },
  { id: 'hfm82', kind: 'volts', make: () => meter('hfm82', 'Bosch HFM, 82 mm housing', 'bosch', 1, true) },
  { id: 'hit102', kind: 'volts', make: () => meter('hit102', 'Nissan sensor in a 4.0 in tube', 'hitachi', tube(101.6, NISSAN_BORE_MM), true) },
  { id: 'pair76', kind: 'pair', make: () => meter('pair76', 'Two Nissan sensors in 3.0 in tubes', 'hitachi', 2 * tube(76.2, NISSAN_BORE_MM), true) },
  { id: 'pair89', kind: 'pair', make: () => meter('pair89', 'Two Nissan sensors in 3.5 in tubes', 'hitachi', 2 * tube(88.9, NISSAN_BORE_MM), true) },
  { id: 'gmls6', kind: 'hz', make: () => meter('gmls6', 'GM LS6 meter, 85 mm', 'ls6', 1, true) },
  { id: 'gm102', kind: 'hz', make: () => meter('gm102', 'GM LS6 sensor in a 4.0 in tube', 'ls6', tube(101.6, GM_LS6_BORE_MM), true) },
];

/** What this engine takes. @param {any} build @returns {'volts'|'hz'|'pair'} */
const kindFor = (build) => {
  const id = build.originPresetId ?? build.presetId ?? '';
  return PRESET_ECU_LAYOUT[id] === 'gm-gen3' ? 'hz' : FACTORY_METER[id] === 'nissan-pair' ? 'pair' : 'volts';
};

/**
 * The meters that go on this engine: its own first, then those its computer can read, small to
 * large. A smaller one than the factory's is left out.
 * @param {any} build
 * @returns {AirMeter[]}
 */
export function airMetersFor(build) {
  const stock = factoryMeterOf(build);
  const kind = kindFor(build);
  return [stock, ...UPGRADES.filter((u) => u.kind === kind).map((u) => u.make()).filter((m) => m.full > stock.full).sort((a, b) => a.full - b.full)];
}

/** @param {any} build @returns {AirMeter|null} the meter fitted; null where the build has none modelled */
export function fittedMeterOf(build) {
  const id = build.sensorHw?.maf;
  if (!id) return null;
  const u = UPGRADES.find((x) => x.id === id);
  return u ? u.make() : factoryMeterOf(build);
}

/** The cam card's figures, which decide how much charge is pushed back out of the cylinder. */
const CAM_KEYS = ['camDuration', 'exhaustCamDuration', 'intakeLiftMm', 'exhaustLiftMm', 'lsaDeg', 'iclDeg'];
/** Engine speeds the reversion is worked out at, RPM. */
const REV_STEP = 500;
/**
 * How much of the charge a cylinder pushes back out reaches the meter, at a crawl on an open
 * throttle: most of it is drawn in by the next cylinder. ESTIMATE, from forum accounts of a few
 * to ten percent over at low speed on big cams; the plenum smooths it out as the pulses come
 * faster (`REV_FADE_RPM`), and a part-shut blade stops it.
 */
const REV_REACH = 0.12;
const REV_FADE_RPM = 2500;
/** @type {Map<string, Map<number, number>>} */
const revCache = new Map();

/**
 * Extra charge this cam pushes back out against the factory one, share of what the cylinder
 * takes in, by engine speed: read off the same gas exchange that fills the cylinder
 * (`backflowShare`). Null on the factory cam, whose own share the factory curve was made with.
 * @param {any} build
 * @returns {((rpm: number) => number)|null}
 */
function reversionOf(build) {
  const p = build.originPresetId ? presetById(build.originPresetId) : null;
  const cfg = build.engineConfig;
  if (!p || CAM_KEYS.every((k) => (cfg[k] ?? null) === (p.engine[k] ?? null))) return null;
  const stock = { ...cfg };
  for (const k of CAM_KEYS) { if (p.engine[k] == null) delete stock[k]; else stock[k] = p.engine[k]; }
  const key = JSON.stringify([cfg, p.id, build.mods]);
  let nodes = revCache.get(key);
  if (!nodes) {
    // A cam slider makes a new engine a step: keep the last few.
    if (revCache.size > 16) revCache.delete(/** @type {string} */ (revCache.keys().next().value));
    revCache.set(key, nodes = new Map());
  }
  const at = (/** @type {number} */ rpm) => {
    let v = nodes.get(rpm);
    if (v == null) {
      const share = (/** @type {any} */ c) => gasExchangeTrace(c, build.mods ?? {}, {}, rpm, BARO_KPA).backflowShare;
      nodes.set(rpm, v = Math.max(0, share(cfg) - share(stock)));
    }
    return v;
  };
  return (rpm) => {
    const x = clamp(rpm, REV_STEP, 8000) / REV_STEP;
    const lo = Math.floor(x);
    return at(lo * REV_STEP) * (1 - (x - lo)) + (x > lo ? at((lo + 1) * REV_STEP) * (x - lo) : 0);
  };
}

/**
 * The air meter as the engine management's hardware carries it, or null where the build has none
 * modelled.
 * @param {any} build
 */
export function airMeterHw(build) {
  const fitted = fittedMeterOf(build);
  if (!fitted) return null;
  const p = build.originPresetId ? presetById(build.originPresetId) : null;
  return {
    fitted, factory: factoryMeterOf(build),
    /** Every meter that goes on this engine, its own first. */
    known: airMetersFor(build),
    /** A bolt-on intake's plain tube around the factory sensor, with no screen or factory bends. */
    plainTubeMm: !fitted.own && build.mods?.intake && !p?.mods?.intake ? NISSAN_BORE_MM * TUBE_BORE_RATIO : 0,
    reversion: build.turboOn || build.blowerId ? null : reversionOf(build),
  };
}

/** A bolt-on intake tube's bore over the factory one's: what makes the meter read by MAF_ERROR_INTAKE. */
const TUBE_BORE_RATIO = Math.sqrt(1 / COEFF.MAF_ERROR_INTAKE);
/** Viscosity of air near 25 °C, Pa·s. */
const AIR_VISCOSITY = 1.84e-5;
/** Flow the profile's effect is counted from, g/s: the scalar is set at full throttle. */
const PROFILE_REF_GPS = 200;

/**
 * Speed at the middle of a round tube over the mean, at this flow: the profile flattens as the
 * flow quickens. The power-law profile, u = U(1 - r/R)^(1/n), whose ratio is (n+1)(2n+1)/2n²,
 * with n rising from 6 to 8.8 between Reynolds numbers of 4,000 and 1.1 million. Textbook
 * (Schlichting's) figures from memory: the search for them opened no page that gives them.
 */
function centreline(gps, boreMm) {
  const re = Math.max(4000, (4 * gps / 1000) / (Math.PI * (boreMm / 1000) * AIR_VISCOSITY));
  const n = clamp(6 + 1.16 * Math.log10(re / 4000), 6, 8.8);
  return ((n + 1) * (2 * n + 1)) / (2 * n * n);
}

/**
 * What the wire reads, over the air the engine really takes in, for reasons of its own rather
 * than its bore's: the tube's flow profile, and air that passes it twice.
 *
 * A wire cannot tell which way the air goes. Charge the cam pushes back past it is counted
 * going out and again coming in, so it reads (F + B) for a true (F - B).
 */
function skew(maf, { gps, rpm, mapKpa, baroKpa }) {
  let revPct = 0;
  if (maf.reversion) {
    const open = clamp((mapKpa / baroKpa - 0.6) / 0.35, 0, 1);
    if (open > 0) revPct = 200 * REV_REACH * open / (1 + (rpm / REV_FADE_RPM) ** 2) * maf.reversion(rpm);
  }
  const profile = maf.plainTubeMm > 0 ? centreline(gps, maf.plainTubeMm) / centreline(PROFILE_REF_GPS, maf.plainTubeMm) : 1;
  return { profile, revPct };
}

/** The signal a meter gives at a flow: its curve read backwards. */
export function signalAt(/** @type {import('./ecuTables.js').Curve} */ table, /** @type {number} */ gps) {
  const { x, z } = table;
  if (gps >= z[z.length - 1]) return x[x.length - 1];
  let i = z.findIndex((v) => v > gps);
  if (i <= 0) return x[Math.max(0, i)];
  return x[i - 1] + ((x[i] - x[i - 1]) * (gps - z[i - 1])) / (z[i] - z[i - 1]);
}

/** The curve the ECU reads its meter with: the one it was given, or its factory meter's own. */
export const ecuMeterCurve = (/** @type {any} */ cal, /** @type {{factory: AirMeter}} */ maf) => cal?.airflow?.mafCurve ?? maf.factory.table;

/** Whether two curves are the same, to the table's own rounding. */
export const sameCurve = (/** @type {any} */ a, /** @type {any} */ b) => a === b || (a.x.length === b.x.length && a.x.every((v, i) => v === b.x[i]) && a.z.every((v, i) => Math.abs(v - b.z[i]) < 0.011));
/** Whether the ECU has been given the fitted meter's own curve. @param {any} cal @param {any} maf */
export const curveMatches = (cal, maf) => sameCurve(ecuMeterCurve(cal, maf), maf.fitted.table);

/**
 * What a coat of dirt or filter oil takes off the reading: it insulates the wire, so little at a
 * trickle and the whole of it from a third of the meter's range up. ESTIMATE, sized to give the
 * lean trims a real one sets a code with.
 */
const DIRT_LOSS = 0.12;
const DIRT_FULL_SHARE = 0.33;

/**
 * One reading of the meter: true airflow in, what the ECU makes of it out.
 *
 * @param {object} a
 * @param {NonNullable<ReturnType<typeof airMeterHw>>} a.maf
 * @param {any} a.cal
 * @param {number} a.gps true airflow, g/s
 * @param {number} a.base the housing's error with the factory sensor in it (`mafErrorFactor`)
 * @param {number} a.rpm
 * @param {number} a.mapKpa
 * @param {number} a.baroKpa
 * @param {boolean} [a.dirty] the wire is coated in dirt or filter oil
 * @returns {{gps: number, signal: number, sat: boolean, dirty: boolean, curvePct: number, revPct: number}} `gps` the
 *   ECU's airflow; `curvePct` how far its curve is off the part's at this signal; `revPct` how
 *   much of the reading is air counted twice
 */
export function readAirMeter({ maf, cal, gps, base, rpm, mapKpa, baroKpa, dirty = false }) {
  const { fitted } = maf;
  const housed = gps * (fitted.own ? 1 : base);
  const { profile, revPct } = skew(maf, { gps, rpm, mapKpa, baroKpa });
  const clean = housed * profile * (1 + revPct / 100);
  const wire = dirty ? clean * (1 - DIRT_LOSS * Math.min(1, clean / (DIRT_FULL_SHARE * fitted.full))) : clean;
  const sat = wire >= fitted.full;
  const signal = signalAt(fitted.table, wire);
  const table = ecuMeterCurve(cal, maf);
  // The factory meter read with its own curve is right by definition, with no round trip
  // through the volts to leave a rounding error in a stock engine's fuel.
  if (!sat && table === fitted.table) return { gps: wire, signal, sat, dirty, curvePct: 0, revPct };
  const read = read1(table, signal);
  const own = Math.min(wire, fitted.full);
  return { gps: read, signal, sat, dirty, curvePct: own > 0 ? (read / own - 1) * 100 : 0, revPct };
}

/**
 * The meter's steady error for code that prices a cell without solving the ECU (TUNE's advisor):
 * the housing's, or, on a meter of another size still read with the old curve, the areas' ratio.
 * @param {number} base `mafErrorFactor`
 * @param {ReturnType<typeof airMeterHw>} maf
 * @param {any} cal
 */
export function meterErrorBase(base, maf, cal) {
  if (!maf) return base;
  if (!maf.fitted.own) return base;
  const mid = maf.fitted.full * 0.5;
  return curveMatches(cal, maf) ? 1 : read1(ecuMeterCurve(cal, maf), signalAt(maf.fitted.table, mid)) / mid;
}

/** The meter's signal as the log prints it, "4.86 V" or "11.2 kHz". */
export const signalText = (/** @type {number} */ s, /** @type {'V'|'Hz'} */ unit) => (unit === 'Hz' ? `${(s / 1000).toFixed(1)} kHz` : `${s.toFixed(2)} V`);
