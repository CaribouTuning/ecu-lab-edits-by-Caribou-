/** A safe base map on a supercharged engine covers the boost it makes (it once dropped the
 * boost rows, so the ECU read its no-boost row at 9 psi). */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { engineOutgrowsTables } from '../src/ui/state/layoutSwitch.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { safeBaseMap } from '../src/ui/state/safeBaseMap.js';
import { pull } from './guidedPlayer.js';

const set = (s, field, value) => reducer(s, { type: ACTIONS.SET_BUILD_FIELD, field, value });

describe('the safe base map on a supercharged engine', () => {
  for (const id of ['vq37vhr', 'ls1']) {
    it(`${id}: has the boost rows, richer and with less spark, and pulls clean`, () => {
      let st = reducer(makeInitialState(), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById(id)) });
      st = set(st, 'mods', { ...st.build.mods, intercooler: true });
      st = set(set(st, 'blowerId', 'tvs1900'), 'injIdx', 4);
      st = set(st, 'blowerRatio', S.starterRatio(st.build, S.tankFuel(st.build)));
      st = reducer(st, safeBaseMap(st).action);
      expect(engineOutgrowsTables(st)).toBe(false);
      const L = S.layoutById(st.tune.layout);
      const [lo, hi] = [100, L.timing.load[0]];
      expect(hi).toBeGreaterThan(130);
      expect(S.readTable(st.tune.timing, L.timing, 5000, hi)).toBeLessThan(S.readTable(st.tune.timing, L.timing, 5000, lo));
      expect(S.readTable(st.tune.afr, L.afr, 5000, hi)).toBeLessThan(12.3);
      const p = pull(st);
      expect(p.events.filter((e) => ['pastTable', 'knock', 'unheardknock', 'lean', 'leanprot'].includes(e.type)).map((e) => e.msg)).toEqual([]);
    }, 120000);
  }
});
