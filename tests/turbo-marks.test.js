/**
 * A turbo VQ37VHR, tuned by typing TUNE's marks and nothing else.
 *
 * The row just above the boost the engine reaches is blended into the pull but is not graded
 * with the rest, and three wrong answers came of it: the 170 kPa cell at 3200 RPM was marked
 * -5 degrees with "no timing is safe at this boost" where the engine takes 11 (its neighbour above
 * was counted at the stock number it was itself told to give up); a cell in that row that was
 * lean itself was never listed, so a tune with no marks left was still scored lean on boost; and
 * the idle column under full load was marked for the boost rows' advance above it.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { safeBaseMap } from '../src/ui/state/safeBaseMap.js';
import { advice, enterSheet, pull } from './guidedPlayer.js';

const set = (st, field, value) => reducer(st, { type: ACTIONS.SET_BUILD_FIELD, field, value });

/** The engine with its turbo, the injector flow typed in and the MAF scaled: marks come next. */
function turboVq37({ comp, turbine, count = 1, curve, cc = 0, intercooler = true }) {
  let st = reducer(makeInitialState({ blank: true }), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('vq37vhr')) });
  for (const [field, value] of Object.entries({
    turboOn: true, compressorIdx: comp, turbineIdx: turbine, turbineCount: count, boostCurve: curve, octaneIdx: 1,
    mods: { ...st.build.mods, intercooler },
    ...(cc ? { injIdx: S.INJECTOR_OPTS.findIndex((o) => o.cc === cc), ecuInjectorCc: cc, mafScalar: 1.09 } : {}),
  })) st = set(st, field, value);
  // New injectors bring their own dead time: the data sheet goes in with their flow.
  return cc ? enterSheet(st, cc) : st;
}

const cellAt = (st, kpa, rpm) => {
  const ax = S.layoutById(st.tune.layout).timing;
  return [ax.load.indexOf(kpa), ax.rpm.indexOf(rpm)];
};

/** Every mark typed as shown. */
function typeMarks(st, a) {
  const tune = { ...st.tune, timing: st.tune.timing.map((r) => [...r]), afr: st.tune.afr.map((r) => [...r]) };
  for (const c of a.overAdvanced) tune.timing[c.ri][c.ci] = c.suggested;
  for (const c of a.wrongMix) if (c.suggested != null) tune.afr[c.ri][c.ci] = c.suggested;
  return { ...st, tune };
}

/** Pull, type every mark, pull again, until nothing is marked. */
function followMarks(st0) {
  let st = st0;
  const rounds = [];
  for (let i = 0; i < 6; i += 1) {
    const p = pull(st);
    const a = advice(st, p);
    rounds.push({ st, p, a });
    if (!a.overAdvanced.length && !a.wrongMix.length) break;
    st = typeMarks(st, a);
  }
  const last = rounds.at(-1);
  const grid = S.layoutById(st.tune.layout).timing;
  return { rounds, last, score: S.computeTuningScore(last.p, S.cellsNotRunBy(last.a.overAdvanced, last.p, grid)) };
}

describe('a turbo VQ37VHR tuned by TUNE\'s marks alone', { timeout: 120000 }, () => {
  it('single large turbo, 12 psi: the 170 kPa cell at 3200 RPM is told what the engine takes', () => {
    const { rounds, last, score } = followMarks(turboVq37({ comp: 2, turbine: 2, curve: [0, 2, 9, 12, 12, 12, 12, 12], cc: 850 }));
    const [ri, ci] = cellAt(last.st, 170, 3200);
    const mark = rounds[0].a.overAdvanced.find((c) => c.ri === ri && c.ci === ci);
    // The knock limit there is about 11.6 degrees.
    expect(mark.suggested).toBeGreaterThanOrEqual(9);
    expect(mark.suggested).toBeLessThanOrEqual(11);
    expect(rounds[0].a.overAdvanced.filter((c) => c.sparkCannotFix)).toEqual([]);
    // And the tune it leads to has no torque hole there: 319 lb-ft once, 384 as it should be.
    expect(rounds[1].p.points.find((q) => q.rpm === 3200).torque).toBeGreaterThan(375);
    expect(Math.max(...rounds[1].p.points.map((q) => q.knockPull || 0))).toBe(0);
    expect(last.a.overAdvanced.length + last.a.wrongMix.length).toBe(0);
    expect(score.score).toBeGreaterThanOrEqual(95);
  });

  it('twin turbos, 10 psi: no marks left means no lean cell left either', () => {
    const { last, score } = followMarks(turboVq37({ comp: 1, turbine: 1, count: 2, curve: [0, 2, 7.5, 10, 10, 10, 10, 10], cc: 650 }));
    expect(last.a.overAdvanced.length + last.a.wrongMix.length).toBe(0);
    expect(last.p.points.filter((q) => q.leanBoostBy > 0.1).map((q) => q.rpm)).toEqual([]);
    expect(score.score).toBeGreaterThanOrEqual(95);
  });

  it('the safe base map leaves no idle-column cell marked for the boost row above it', () => {
    const st = turboVq37({ comp: 1, turbine: 1, curve: [7, 7, 7, 7, 7, 7, 7, 7], intercooler: false });
    const done = reducer(st, safeBaseMap(st).action);
    const a = advice(done, pull(done));
    expect(a.overAdvanced.filter((c) => c.rpm <= S.IDLE_COLUMN_MAX_RPM).map((c) => `${c.map} kPa ${c.rpm} RPM: ${c.current} to ${c.suggested}`)).toEqual([]);
  });
});
