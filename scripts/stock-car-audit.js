#!/usr/bin/env node
/**
 * What a tuner would read off each factory engine with nothing changed: warm idle, a cruise, a
 * full-throttle pull, a turbo's spool, the fuel trims and a tip-in. Printed beside the range a
 * healthy real car sits in, so a number that is off shows. It only measures: it fails nothing.
 *
 *   node scripts/stock-car-audit.js [preset id ...] [--json]
 *
 * The ranges are RANGES below, each with where it comes from. Several are a tuner's rule of
 * thumb and say so.
 */

import * as S from '../src/sim/index.js';

/** [low, high, where the range comes from] */
export const RANGES = {
  idleMap: [28, 45, '17-21 inHg of vacuum is 30-44 kPa absolute at sea level; engineerfix.com gives 35-50, C5 owners log 29-30 on a stock LS1'],
  idleSpark: [8, 22, 'Nissan VQ35DE service manual 15 ± 5°; GM Gen III stock tables about 20-24° (docs/realism.md)'],
  idlePw: [1.5, 3.5, 'rule of thumb, port injection with its dead time'],
  idleLambda: [0.98, 1.02, 'closed loop at stoichiometric'],
  trim: [-5, 5, 'rule of thumb: a healthy stock car holds its trims within about ±5%'],
  cruiseBsfc: [0.50, 0.64, 'EPA-measured engines at 2000 RPM and 2 bar BMEP: 0.53-0.56 lb/hp·h (data/realism/epa: LCV 323, LV3 about 341, SKYACTIV-G about 335 g/kWh). The top is widened for older engines by an ESTIMATE'],
  overrunMap: [12, 35, 'rule of thumb: a closed throttle at speed pulls about 15-25 kPa. No source opened'],
  freeRev: [0.5, 1.5, 'ESTIMATE: seconds from 2000 to 6000 RPM in neutral at full throttle'],
  cruiseSpark: [25, 45, 'rule of thumb; GM trucks 28-45° at a light cruise (docs/realism.md)'],
  wotLambda: [0.76, 0.98, 'tests/benchmark.test.js'],
  wotSpark: [8, 32, 'rule of thumb: 8-20° on boost, 22-32° without'],
  wotEgt: [750, 950, 'rule of thumb at the port at rated power; ASME J. Eng. Gas Turbines Power 132(11) for the 950 °C ceiling'],
  wotBsfc: [0.42, 0.60, 'docs/accuracy.md: EngineLabs and Garrett'],
  duty: [50, 90, 'rule of thumb: a factory injector is sized for about 70-85% at rated power'],
  tipIn: [0.80, 1.12, 'rule of thumb: a good transient tune keeps a warm tip-in inside about ±12% of target'],
};

const at = (points, rpm) => points.reduce((b, p) => (Math.abs(p.rpm - rpm) < Math.abs(b.rpm - rpm) ? p : b));

/**
 * Runs the live engine on a pedal schedule, held near a speed by a brake once the pedal opens.
 * @param {ReturnType<typeof S.buildRig>} rig
 * @param {{seconds: number, pedal?: (t: number) => number, holdRpm?: number, from?: any}} opts
 */
function live(rig, { seconds, pedal = () => 0, holdRpm, from }) {
  const cfg = rig.liveCfg({});
  let s = from ?? { ...S.makeLiveState(), cranking: true, coolantC: 88, oilC: 88 };
  const rows = [];
  let integ = 0;
  for (let i = 0; i < Math.round(seconds / 0.05); i += 1) {
    const throttle = pedal(i * 0.05);
    let load = 0;
    if (holdRpm && throttle > 0) {
      const err = s.rpm - holdRpm;
      integ = Math.max(0, integ + err * 0.05);
      load = Math.max(0, 0.4 * err + 0.3 * integ);
    }
    s = S.liveStep(s, 0.05, { throttle, load }, cfg);
    rows.push(s.ecu.log[s.ecu.log.length - 1]);
  }
  return { state: s, rows };
}

const mean = (rows, key) => rows.reduce((a, r) => a + r[key], 0) / rows.length;

/** The throttle opening that makes about 2 bar BMEP at 2000 RPM, by bisection. */
function cruise(rig) {
  let lo = 1; let hi = 40; let p = null;
  for (let i = 0; i < 7; i += 1) {
    const mid = (lo + hi) / 2;
    p = at(rig.pull(mid).points, 2000);
    if (p.bmep < 2) lo = mid; else hi = mid;
  }
  return { throttle: (lo + hi) / 2, ...p };
}

/** @param {string} id */
export function auditPreset(id) {
  const rig = S.buildRig({ preset: id });
  const wot = rig.pull(100).points;
  const peak = wot.reduce((b, p) => (p.hp > b.hp ? p : b));
  const crz = cruise(rig);
  const idleRun = live(rig, { seconds: 45 });
  const idle = idleRun.rows.slice(-100);
  // Twenty seconds of light throttle on a brake, then full throttle in one step.
  const tip = live(rig, { seconds: 30, holdRpm: 2000, from: idleRun.state, pedal: (t) => (t < 25 ? 12 : 100) });
  const steady = tip.rows.slice(400, 500);
  const after = tip.rows.slice(500, 560);
  // Out of gear: flat out from idle for two seconds, then the pedal shut.
  const blip = live(rig, { seconds: 6, from: idleRun.state, pedal: (t) => (t < 2 ? 100 : 0) }).rows;
  const from = blip.findIndex((r) => r.rpm > 2000); const to = blip.findIndex((r) => r.rpm > 6000);
  const overrun = blip.slice(44).filter((r) => r.rpm > 2500 && r.rpm < 5000);
  const off = after.map((r) => r.lambda / r.lambdaTarget);
  const peakBoost = Math.max(...wot.map((p) => p.boostPsi));
  const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;
  const r3 = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
  return {
    id,
    idleRpm: Math.round(mean(idle, 'rpm')), idleMap: r1(mean(idle, 'map')), idlePw: r3(mean(idle, 'pw')),
    idleSpark: r1(mean(idle, 'timing')), idleLambda: r3(mean(idle, 'lambda')), idleTrim: r1(mean(idle, 'stft') + mean(idle, 'ltft')),
    idleEgt: Math.round(mean(idle, 'egt')),
    cruiseBsfc: crz.bsfc, cruiseBmep: r1(crz.bmep), cruiseMap: crz.map, cruiseSpark: crz.timing, cruiseEgt: crz.egt, cruiseMaf: crz.maf,
    liveMap: r1(mean(steady, 'map')), trim: r1(mean(steady, 'stft') + mean(steady, 'ltft')),
    wotLambda: peak.lambda, wotSpark: peak.timing, wotEgt: peak.egt, wotBsfc: peak.bsfc, duty: peak.duty, peakRpm: peak.rpm,
    freeRev: to > 0 ? r3((to - from) * 0.05) : null, overrunMap: overrun.length ? r1(mean(overrun, 'map')) : null,
    knock: Math.max(...wot.map((p) => p.knockPull)), minMargin: Math.min(...wot.map((p) => p.margin)),
    tipLean: r3(Math.max(...off)), tipRich: r3(Math.min(...off)),
    lowSpark: at(wot, 2000).timing, midSpark: at(wot, 3500).timing,
    peakBoost: r1(peakBoost), spoolRpm: peakBoost > 1 ? wot.find((p) => p.boostPsi >= 0.9 * peakBoost)?.rpm : null,
    boost2000: at(wot, 2000).boostPsi,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const ids = args.filter((a) => !a.startsWith('--'));
  for (const id of ids.length ? ids : S.ENGINE_PRESETS.map((p) => p.id)) {
    const row = auditPreset(id);
    if (args.includes('--json')) { console.log(JSON.stringify(row)); continue; }
    const outside = Object.entries(RANGES).flatMap(([k, [lo, hi]]) => {
      const vals = k === 'tipIn' ? [['tipLean', row.tipLean], ['tipRich', row.tipRich]] : [[k, row[k]]];
      return vals.filter(([, v]) => v != null && (v < lo || v > hi)).map(([n, v]) => `${n} ${v} (${lo}-${hi})`);
    });
    console.log(`${id}: ${outside.length ? outside.join(', ') : 'inside every range'}`);
  }
}
