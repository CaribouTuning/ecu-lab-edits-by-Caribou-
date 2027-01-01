/** The guide's pull steps are ticked by the pulls themselves (state/tuneStart.js). */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { nextStep } from '../src/ui/flow.js';
import { boostSteps, safeBaseMap } from '../src/ui/state/safeBaseMap.js';
import { guideStepNow, guidedSteps, noteGuidePull, readGuidePulls } from '../src/ui/state/tuneStart.js';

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

  it('says which pull knocked, and sends the player to SPARK for it', () => {
    const st = reducer(makeInitialState(), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('vq35de-revup')) });
    const target = /** @type {any} */ ({ ...st.tune, mafScalar: st.build.mafScalar });
    const air = (pulls) => guidedSteps({ build: st.build, tune: st.tune, target, samples: [], pulls }).find((s) => s.id === 'air');
    const forty = { throttle: 40, psi: 0, clean: true, knock: false };
    expect(air([forty])).toMatchObject({ go: 'airflow', done: false });
    expect(air([forty]).text).toMatch(/log is clean: no lean, no missed mixture and no knock/);
    const knocked = air([forty, { throttle: 70, psi: 0, clean: false, knock: true }]);
    expect(knocked).toMatchObject({ go: 'spark', done: false });
    expect(knocked.brief).toMatch(/^The last pull, at 70% throttle, knocked\./);
    // A full pull's knock is the pull step's, not this one's; and a clean pull ends it.
    expect(air([forty, { throttle: 100, psi: 0, clean: false, knock: true }]).brief).toBeUndefined();
    expect(air([forty, { throttle: 70, psi: 0, clean: true, knock: false }]).done).toBe(true);
    // The pull itself records it.
    noteGuidePull({ build: st.build, tune: st.tune, loadKpa: 70, result: { events: [{ type: 'knock' }] } });
    expect(readGuidePulls()?.pulls.at(-1)).toMatchObject({ throttle: 70, clean: false, knock: true });
  });
});

describe('a build its injectors cannot feed', () => {
  const set = (st, field, value) => reducer(st, { type: ACTIONS.SET_BUILD_FIELD, field, value });
  const guide = (st) => {
    const made = safeBaseMap(st);
    return { made, steps: guidedSteps({ build: st.build, tune: st.tune, target: made.action, samples: made.samples, clean: made.clean, parts: made.parts }) };
  };
  it('is told to fit bigger ones first, of a size that feeds it', () => {
    let st = reducer(makeInitialState(), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('fa20d')) });
    st = set(set(st, 'mods', { ...st.build.mods, intercooler: true }), 'blowerId', 'tvs1900');
    st = set(st, 'blowerRatio', S.starterRatio(st.build, S.tankFuel(st.build)));
    const { made, steps } = guide(st);
    expect(made.clean).toBe(false);
    const now = guideStepNow(steps);
    expect(now).toMatchObject({ id: 'bigger-injectors', go: 'build:fuel', done: false });
    const cc = Number(/fit (\d+) cc\/min injectors/.exec(now.text)?.[1]);
    // The Next bar takes the player to the same part of the bench.
    expect(nextStep(/** @type {any} */ ({ mode: 'sandbox', attention: [], guide: { n: 1, of: steps.length, title: now.short, go: now.go, checkable: true } }))).toMatchObject({ go: 'build:fuel', label: 'Build bench' });

    // Fed, it draws more air than the factory meter can read (5.12 V), as a blown BRZ does: the log
    // asks for a bigger meter, and that is the last part in its way.
    const fed = set(st, 'injIdx', S.INJECTOR_OPTS.findIndex((o) => o.cc === cc));
    expect(guide(fed).made.parts.map((e) => e.type)).toEqual(['mafsat']);
    const fitted = set(fed, 'sensorHw', { ...fed.build.sensorHw, maf: 'hit76' });
    const after = guide(fitted);
    expect(after.made.clean).toBe(true);
    expect(after.made.parts.map((e) => e.type)).not.toContain('fuel');
    expect(after.steps.map((s) => s.id)).not.toContain('bigger-injectors');
    // Next, the new meter's curve, then the injectors' own figures.
    expect(guideStepNow(after.steps).id).toBe('maf-curve');
    expect(after.steps.map((s) => s.id)).toContain('injectors');
  }, 300_000);
});
