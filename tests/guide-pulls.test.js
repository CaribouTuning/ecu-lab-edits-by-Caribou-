/** The guide's pull steps are ticked by the pulls themselves (state/tuneStart.js). */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { boostSteps, safeBaseMap } from '../src/ui/state/safeBaseMap.js';
import { guideStepNow, guidedSteps } from '../src/ui/state/tuneStart.js';

describe('following the guide on a turbo engine', () => {
  it('walks part throttle, the first full pull, then the boost, each only once pulled clean', () => {
    let st = reducer(makeInitialState(), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('2jz-gte')) });
    st = reducer(st, { type: ACTIONS.SET_BUILD_FIELD, field: 'boostCurve', value: st.build.boostCurve.map((b) => (b > 0 ? b + 4 : b)) });
    const made = safeBaseMap(st); st = reducer(st, made.action);
    const [low, ...rest] = boostSteps(st.build); const top = rest[rest.length - 1];
    const on = (pulls) => guideStepNow(guidedSteps({ build: st.build, tune: st.tune, target: made.action, samples: made.samples, pulls })).id;
    const part = [{ throttle: 40, psi: low, clean: true }, { throttle: 70, psi: low, clean: true }];
    expect(on([])).toBe('air');
    expect(on([part[0]])).toBe('air');
    expect(on(part)).toBe('pull');
    expect(on([...part, { throttle: 100, psi: low, clean: false }])).toBe('pull');
    const first = [...part, { throttle: 100, psi: low, clean: true }];
    expect(on(first)).toBe('boost');
    const all = guidedSteps({ build: st.build, tune: st.tune, target: made.action, samples: made.samples, pulls: [...first, { throttle: 100, psi: top, clean: true }] });
    expect(all.every((s) => s.done)).toBe(true);
  }, 120000);
});
