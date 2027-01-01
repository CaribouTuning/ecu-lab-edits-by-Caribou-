/**
 * Oversized injectors cost fuelling accuracy where pulses are short (#39).
 *
 * Intent tests, by design: they pin directions and thresholds the spec names (T1–T5 in
 * docs/superpowers/specs/2026-11-06-oversized-injector-cost-design.md; T6–T10 are in
 * tests/port-kit.test.js), not magnitudes. T1–T4 are as they stand since each injector carries
 * its own data sheet: a modern 1300 cc injector idles a six cleanly once the ECU has it.
 * Every run is a live engine settled at a hot idle with closed loop OFF, so the mixture
 * shows the metering error directly instead of a trim hiding it.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeEngine, pullAtKpa, runLive } from './ecuHarness.js';

const idx = (cc) => S.INJECTOR_OPTS.findIndex((o) => o.cc === cc);
const E85 = S.OCTANE_OPTS.findIndex((o) => o.stoich < 12);

/**
 * Hot-idle λ against target, closed loop off, scaling matched to the fitted size.
 * @param {{preset?: string, cc: number, build?: object, cal?: object}} o
 */
function idleLambda({ preset, cc, build = {}, cal = {} }) {
  const eng = makeEngine({
    preset,
    build: { injIdx: idx(cc), ecuInjectorCc: cc, ...build },
    cal: { 'fuel.closedLoop': false, ...cal },
  });
  // Averaged over the last second: a big injector's shots differ a little from one to the next.
  const rows = runLive(eng, { seconds: 8 }).rows.slice(-20);
  return rows.reduce((sum, r) => sum + r.lambda / r.lambdaTarget, 0) / rows.length;
}

/** A 0.6 L four (an idling car's own drag lifts an 0.8 L off the effect): cylinders far smaller than anything shipped (the smallest is about 0.5 L). */
const TINY_FOUR = {
  ...S.DEFAULT_ENGINE_CONFIG, configuration: 'I4', bore: 60, stroke: 53, displacementL: 0.599,
};

describe('ballistic threshold grows with flow rating', () => {
  it('is 0.35 ms at the reference size and longer for a bigger injector, but where the maker gives its own', () => {
    expect(S.ballisticFromMs(315)).toBe(0.35);
    expect(S.ballisticFromMs(850)).toBeGreaterThan(S.ballisticFromMs(315));
    // Injector Dynamics gives the ID1300-XDS a minimum effective pulse of 0.32 ms.
    expect(S.ballisticFromMs(1300)).toBe(0.32);
  });

  it('delivers the reference injector exactly as before', () => {
    expect(S.ballisticOpenMs(0.2)).toBe((0.2 * 0.2) / 0.35);
    expect(S.ballisticOpenMs(0.5)).toBe(0.5);
  });

  it('puts the same opening deeper into the ballistic region on a bigger injector', () => {
    expect(S.ballisticOpenMs(0.4, 850)).toBeLessThan(0.4);
    expect(S.ballisticOpenMs(0.4, 315)).toBe(0.4);
  });
});

describe('idle cost of oversized injectors (T1–T5)', () => {
  it('T1: idles every shipped engine the same on 315 and 850 cc, each with its own data', () => {
    for (const preset of S.ENGINE_PRESETS) {
      const small = idleLambda({ preset: preset.id, cc: 315 });
      const big = idleLambda({ preset: preset.id, cc: 850 });
      // Within the scatter of an 850 cc injector open a little under its 0.6 ms shortest repeatable pulse.
      expect(Math.abs(big / small - 1), preset.id).toBeLessThan(0.015);
    }
  });

  // Measured against the same engine on 315 cc: the injector's cost, apart from how close the
  // engine's own open-loop idle sits to its target (a factory B58 idles a few percent rich of it
  // with the trims off, on any injector).
  it('T2: idles a six on 1300 cc with their data sheet entered, and not with the size alone', () => {
    const { deadTime, shortPulse } = S.injectorDataFor(315);
    for (const preset of ['vq35hr', 'b58-m1']) {
      const small = idleLambda({ preset, cc: 315 });
      expect(Math.abs(idleLambda({ preset, cc: 1300 }) / small - 1), preset).toBeLessThan(0.02);
      const sizeOnly = idleLambda({ preset, cc: 1300, cal: { 'injector.deadTime': deadTime, 'injector.shortPulse': shortPulse } });
      expect(Math.abs(sizeOnly / small - 1), preset).toBeGreaterThan(0.1);
    }
  });

  it('T3: still runs lean where even the 1300s are held open for less than their shortest pulse', () => {
    const lean = idleLambda({ build: { engineConfig: TINY_FOUR }, cc: 1300 });
    expect(lean / idleLambda({ build: { engineConfig: TINY_FOUR }, cc: 315 })).toBeGreaterThan(1.1);
  });

  it('T4: cannot be tuned back there: the shortest pulse they repeat is well over what it needs', () => {
    const lam = idleLambda({
      cc: 1300, build: { engineConfig: TINY_FOUR },
      cal: { 'injector.minEffPwMs': S.ballisticFromMs(1300) },
    });
    // Past the 25% trim limit while this engine idled without its car's own drag; 14% rich with it.
    expect(lam).toBeLessThan(0.9);
  });

  it('T5: costs less on E85, whose pulses are longer', () => {
    // On the engine small enough for the cost to show (T3), each against the same fuel on 315 cc.
    const cost = (build) => Math.abs(idleLambda({ cc: 1300, build }) / idleLambda({ cc: 315, build }) - 1);
    const gas = cost({ engineConfig: TINY_FOUR });
    expect(gas).toBeGreaterThan(0.1);
    expect(cost({ engineConfig: TINY_FOUR, octaneIdx: E85 })).toBeLessThan(gas / 2);
  });
});

describe('the pull log reports it', () => {
  // The brief's 30 kPa is not light enough: at 1500 RPM a 1300 cc injector opens for 0.50 ms,
  // above its 0.43 ms threshold. 25 kPa (0.39 ms there) is inside the region. A pull's load is
  // a throttle opening, so `pullAtKpa` finds the one that holds its first point there.
  const LIGHT_KPA = 25;
  const ballisticEvents = (pull) => pull.events.filter((e) => e.type === 'ballistic');

  it('reports a light-load pull on 1300 cc, with cause and fix', () => {
    const eng = makeEngine({ preset: 'vq35hr', build: { injIdx: idx(1300), ecuInjectorCc: 1300 } });
    const [ev] = ballisticEvents(pullAtKpa(eng, LIGHT_KPA));
    expect(ev).toBeTruthy();
    expect(ev.msg).toMatch(/1300cc/);
    // The threshold to the open time's own precision: rounded to 0.43 it would read as
    // shorter than an opening of 0.431 ms the event calls short of it.
    expect(ev.msg).toContain(`short of the ${S.ballisticFromMs(1300).toFixed(3)} ms`);
    expect(ev.cause.length).toBeGreaterThan(40);
    expect(ev.fix).toMatch(/minimum effective pulse/);
  });

  it('says nothing on the stock injectors, or once the minimum pulse is set', () => {
    expect(ballisticEvents(pullAtKpa(makeEngine({ preset: 'vq35hr' }), LIGHT_KPA))).toHaveLength(0);
    const tuned = makeEngine({
      preset: 'vq35hr', build: { injIdx: idx(1300), ecuInjectorCc: 1300 },
      cal: { 'injector.minEffPwMs': S.ballisticFromMs(1300) },
    });
    expect(ballisticEvents(pullAtKpa(tuned, LIGHT_KPA))).toHaveLength(0);
  });

  it('names a minimum pulse that clears the event when typed in exactly', () => {
    const build = { injIdx: idx(1300), ecuInjectorCc: 1300 };
    const [ev] = ballisticEvents(pullAtKpa(makeEngine({ preset: 'vq35hr', build }), LIGHT_KPA));
    const named = Number(ev.fix.match(/minimum effective pulse to about ([\d.]+) ms/)[1]);
    // A value the field can hold (its own step), and not short of the threshold.
    const step = S.ECU_META.find((m) => m.path === 'injector.minEffPwMs').step;
    expect(Math.abs(named / step - Math.round(named / step))).toBeLessThan(1e-9);
    expect(named).toBeGreaterThanOrEqual(S.ballisticFromMs(1300));
    const tuned = makeEngine({ preset: 'vq35hr', build, cal: { 'injector.minEffPwMs': named } });
    expect(ballisticEvents(pullAtKpa(tuned, LIGHT_KPA))).toHaveLength(0);
  });

  it('offers a port injection kit only to a direct engine that has none', () => {
    const build = { injIdx: idx(1300), ecuInjectorCc: 1300 };
    const fixOf = (patch) => ballisticEvents(pullAtKpa(makeEngine({ preset: 'b58-m1', build: { ...build, ...patch } }), LIGHT_KPA))[0].fix;
    expect(fixOf({})).toMatch(/add a port injection kit/);
    // Fitted, on factory staging: the direct injectors still carry this load, and the
    // event is theirs, but there is no kit left to suggest.
    expect(fixOf({ portKit: { injIdx: idx(1300), ecuInjectorCc: 1300 } })).not.toMatch(/port injection kit/);
  });

  it('logs the injector open time on the live engine', () => {
    expect(S.LOG_CHANNELS.some((c) => c.id === 'injOpen')).toBe(true);
    const r = runLive(makeEngine({ preset: 'vq35hr' }), { seconds: 4 }).rows.at(-1);
    expect(r.injOpen).toBeGreaterThan(0);
  });
});
