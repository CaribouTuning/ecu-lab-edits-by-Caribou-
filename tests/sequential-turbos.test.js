/**
 * Sequential turbos (the 2JZ-GTE) and individual throttles (the RB26DETT): what is in use at a
 * speed, that no other engine is touched, and that the ECU's changeover does what it says.
 */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { equivalentOpening } from '../src/sim/throttle.js';
import { at, makeEngine, runLive } from './ecuHarness.js';

const SEQ = { prespoolRpm: 3500, changeoverRpm: 4000 };
const presetOf = (id) => /** @type {any} */ (S.ENGINE_PRESETS.find((p) => p.id === id));
const pair = S.turbineWithCount(S.TURBINE_OPTS[0], 2);
const pumps = S.compressorWithCount(S.COMPRESSOR_OPTS[0], 2);
/** The 2JZ with its second turbo joining at a speed. */
const joinsAt = (changeoverRpm, prespoolRpm = changeoverRpm - 500) => makeEngine({
  preset: '2jz-gte', cal: { 'sequential.changeoverRpm': changeoverRpm, 'sequential.prespoolRpm': prespoolRpm },
}).pull(100);

describe('what a sequential pair has in use', () => {
  it('is one turbo below the changeover and both from it', () => {
    const t = S.withSequence(pair, SEQ);
    const c = S.withSequence(pumps, SEQ);
    expect(S.turbineInUse(t, 2000).effectiveAreaM2).toBeCloseTo(pair.effectiveAreaM2 / 2, 9);
    expect(S.compressorInUse(c, 2000).chokeFlowKgS).toBeCloseTo(pumps.chokeFlowKgS / 2, 9);
    expect(S.turbineInUse(t, 4000).effectiveAreaM2).toBe(pair.effectiveAreaM2);
    expect(S.compressorInUse(c, 4000).chokeFlowKgS).toBe(pumps.chokeFlowKgS);
    expect([S.turbosOnline(t, 3999), S.turbosOnline(t, 4000), S.turbosOnline(pair, 4000)]).toEqual([1, 2, null]);
  });

  it('opens the bypass between the two speeds, and that gas makes no boost', () => {
    const t = S.withSequence(pair, SEQ);
    const [before, open] = [S.turbineInUse(t, 3500), S.turbineInUse(t, 3999)];
    expect(open.effectiveAreaM2).toBeGreaterThan(before.effectiveAreaM2 * 1.2);
    expect(open.effectiveAreaM2 * open.turbineEff).toBeCloseTo(before.effectiveAreaM2 * before.turbineEff, 9);
  });

  it('leaves every other engine its own turbos, and a single turbo has no sequence', () => {
    expect(S.turbineInUse(pair, 2000)).toBe(pair);
    expect(S.compressorInUse(pumps, 2000)).toBe(pumps);
    expect(S.sequenceOf({}, { sequential: SEQ }, 2)).toBeNull();
    expect(S.sequenceOf({ sequential: SEQ }, null, 1)).toBeNull();
    for (const p of S.ENGINE_PRESETS) {
      const e = /** @type {any} */ (p.engine);
      expect(!!e.sequential, p.id).toBe(p.id === '2jz-gte');
      expect(!!e.throttles, p.id).toBe(p.id === 'rb26dett');
    }
  });
});

describe('the 2JZ-GTE changing over', () => {
  const stock = makeEngine({ preset: '2jz-gte' }).pull(100);

  it('steps up in torque as the back-pressure of one turbine goes away, on the same boost', () => {
    const [a, b] = [at(stock, 3900), at(stock, 4000)];
    expect([a.turbos, b.turbos]).toEqual([1, 2]);
    expect(b.boostPsi).toBeCloseTo(a.boostPsi, 0);
    expect(b.emp).toBeLessThan(a.emp - 20);
    expect(b.torque).toBeGreaterThan(a.torque * 1.03);
    expect(stock.events.filter((e) => e.type === 'sequence')).toEqual([]);
  });

  it('left on one turbo too long, loses its boost and the log names the changeover', () => {
    const late = joinsAt(6000);
    expect(at(late, 5500).boostPsi).toBeLessThan(at(stock, 5500).boostPsi / 2);
    const e = late.events.find((x) => x.type === 'sequence');
    expect(e?.fix).toContain('Second turbo joins');
    expect(at(late, 6500).torque).toBeCloseTo(at(stock, 6500).torque, 0);
  });

  it('at 0 runs both from idle: a true twin, with no changeover to report', () => {
    const twin = joinsAt(0, 0);
    expect(twin.points.every((p) => p.turbos === undefined)).toBe(true);
    expect(at(twin, 2500).emp).toBeLessThan(at(stock, 2500).emp);
  });

  it('builds boost sooner on one turbo than on two, held at 2500 RPM', () => {
    const boostAfter = (/** @type {object} */ cal) => {
      const { rows } = runLive(makeEngine({ preset: '2jz-gte', cal }), { seconds: 4.5, pedal: (t) => (t < 4 ? 15 : 100), holdRpm: 2500 });
      return rows[Math.round(4.2 / 0.05)].map;
    };
    expect(boostAfter({})).toBeGreaterThan(boostAfter({ 'sequential.changeoverRpm': 0 }) + 4);
  });

  it('shows its fields only on a pair that has the valves', () => {
    const hw = (/** @type {string} */ preset, build = {}) => !!S.ecuHardwareOf(makeEngine({ preset, build }).build).sequential;
    expect([hw('2jz-gte'), hw('2jz-gte', { turbineCount: 1 }), hw('n54'), hw('rb26dett')]).toEqual([true, false, false, false]);
  });
});

describe('six throttles', () => {
  const six = S.deriveEngine(presetOf('rb26dett').engine);
  const one = S.deriveEngine({ ...presetOf('rb26dett').engine, throttles: undefined });

  it('open more area early, and are one body shut and wide open', () => {
    expect(equivalentOpening(0.2, six)).toBeGreaterThan(0.25);
    expect(equivalentOpening(0, six)).toBe(0);
    expect(equivalentOpening(1, six)).toBeCloseTo(1, 6);
    for (const f of [0, 0.1, 0.5, 1]) expect(equivalentOpening(f, one)).toBe(f);
    let last = 0;
    for (let f = 0; f <= 1; f += 0.05) { const x = equivalentOpening(f, six); expect(x).toBeGreaterThanOrEqual(last); last = x; }
  });

  it('change part throttle and leave full throttle alone', () => {
    const six6 = makeEngine({ preset: 'rb26dett' });
    const one1 = makeEngine({ preset: 'rb26dett', build: { engineConfig: { ...six6.build.engineConfig, throttles: undefined } } });
    expect(at(six6.pull(20), 3500).map).toBeGreaterThan(at(one1.pull(20), 3500).map);
    expect(Math.abs(at(six6.pull(100), 5500).torque - at(one1.pull(100), 5500).torque)).toBeLessThanOrEqual(1);
  });

  it('idle steadily', () => {
    const { rows, state } = runLive(makeEngine({ preset: 'rb26dett' }), { seconds: 20 });
    expect(state.running).toBe(true);
    const tail = rows.slice(-100).map((r) => r.rpm);
    expect(Math.max(...tail) - Math.min(...tail)).toBeLessThan(120);
  });
});
