/**
 * Every engine opens on the plug gap its maker sets. All of them once opened on 1.0 mm, a
 * naturally aspirated engine's gap: a B58 (0.030 in, 0.76 mm) with a point more compression
 * then misfired on over half its events, on an ignition nobody had touched.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';

const TURBO = ['n54', 'b58-m0', 'b58-m1', 'ea888-gti', 'ea888-r', 'fa20dit', 'ej257'];
const open = (id) => reducer(makeInitialState(), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById(id)) });

describe('the plug gap an engine leaves the factory with', () => {
  it.each(TURBO)('%s: closed up for boost', (id) => {
    expect(S.stockPlugGapMm(S.presetById(id))).toBe(0.8);
    expect(open(id).build.plugGapMm).toBe(0.8);
  });

  it('a naturally aspirated engine keeps the wide one, also after a turbo engine was open', () => {
    const st = reducer(open('b58-m1'), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('ls1')) });
    expect(st.build.plugGapMm).toBe(1.0);
  });
});
