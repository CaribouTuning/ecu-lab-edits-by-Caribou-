/**
 * The advice keeps the points it has solved on an engine, so an edit to one cell only solves
 * what the cell touched. It must never answer with a point from another question: every
 * advice here is compared with the same one from an engine it has never seen.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';

import { makeEngine } from './ecuHarness.js';

/** The advice, and the same advice with nothing remembered (a new breathing function). */
function both(eng, pull, over = {}) {
  const args = {
    ve: eng.tables.ve, veTruth: eng.veTruth, timing: eng.tables.timing, afr: eng.tables.afr, layout: eng.tables.layout,
    camAt: eng.camAt, derived: eng.derived, fuel: eng.fuel, mods: eng.build.mods, turboOn: eng.build.turboOn,
    boostCurve: eng.build.boostCurve, compressor: eng.compressor, turbine: eng.turbine,
    injectorCc: S.INJECTOR_OPTS[eng.build.injIdx].cc, ecuInjectorCc: eng.build.ecuInjectorCc, mafScalar: eng.build.mafScalar ?? 1,
    mafErrorBase: S.mafErrorFactor(eng.build.mods, eng.build.turboOn), pull,
    exhaustDia: S.EXHAUST_DIA_OPTS[eng.build.exhaustDiaIdx].dia, ...over,
  };
  const truth = eng.veTruth;
  return [S.calibrationAdvice(args), S.calibrationAdvice({ ...args, veTruth: (rpm, kpa) => truth(rpm, kpa) })];
}

describe('advice from remembered points', () => {
  it.each(['vq35de-revup', 'ea888-gti'])('is the advice a fresh solve gives, after edits and changed parts: %s', { timeout: 60000 }, (id) => {
    const eng = makeEngine({ preset: id });
    const pull = eng.pull(100);
    const same = (over) => { const [kept, fresh] = both(eng, pull, over); expect(kept).toEqual(fresh); return kept; };
    const first = same();
    const edit = (table, r, c, by) => table.map((row, ri) => row.map((v, ci) => (ri === r && ci === c ? v + by : v)));
    const { ve, timing, afr } = eng.tables;
    expect(same({ timing: edit(timing, 1, 8, 6) })).not.toEqual(first);
    if (eng.build.turboOn) { expect(same()).toEqual(first); return; }
    same({ ve: edit(ve, 2, 7, 4) });
    same({ afr: edit(afr, 1, 9, 1) });
    // Something every point shares: nothing kept may answer for it.
    expect(same({ fuel: S.OCTANE_OPTS[2] })).not.toEqual(first);
    same({ mafScalar: 1.1 });
    same({ health: { piston: 40, bearing: 70, valve: 70 } });
    expect(same()).toEqual(first);
  });
});
