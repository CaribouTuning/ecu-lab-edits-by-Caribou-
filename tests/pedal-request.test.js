import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { fixLinks } from '../src/ui/components/fixLinks.js';
import { groupByCause } from '../src/ui/components/fixOrder.js';
import { at, runLive } from './ecuHarness.js';

/**
 * The pedal is a request (src/sim/ecu/pedalRequest.js): the ECU's pedal tables decide how far the
 * throttle opens for it, on a dyno pull and in LIVE alike, and the log says when they hold it shut.
 */
const PATH = 'torque.pedalRequest';
const table = (/** @type {any} */ eng) => S.getCal(eng.cal, PATH);
/** The table with the blade held at `pct` from `from` RPM up, whatever the pedal. */
const capped = (/** @type {any} */ t, /** @type {number} */ pct, from = 0) => ({ ...t, z: t.z.map((/** @type {number[]} */ row) => row.map((v, i) => (t.x[i] >= from ? Math.min(v, pct) : v))) });
const caps = (/** @type {any} */ pull) => pull.events.filter((/** @type {any} */ e) => e.type === 'pedalcap');

describe('pedal request table', () => {
  const stock = S.buildRig({ preset: 'vq35de' });
  const stockPull = stock.pull();
  const held = S.buildRig({ preset: 'vq35de', cal: { [PATH]: capped(table(stock), 40, 4000) } });
  const heldPull = held.pull();

  it('is neutral on the VQ35s: the throttle follows the pedal and the log says nothing', () => {
    for (const p of stockPull.points) expect([p.pedal, p.throttle]).toEqual([100, 100]);
    expect(caps(stockPull)).toEqual([]);
  });

  it('caps a full-pedal pull, logs both, and takes the power with it', () => {
    const p = at(heldPull, 5000);
    expect(p.pedal).toBe(100);
    expect(p.throttle).toBeCloseTo(40, 0);
    expect(p.map).toBeLessThan(at(stockPull, 5000).map - 5);
    expect(heldPull.peakHp).toBeLessThan(stockPull.peakHp * 0.9);
    // Below the held speeds nothing changes.
    expect(at(heldPull, 2500).hp).toBe(at(stockPull, 2500).hp);
  });

  it('names the table, the rows and the speeds, and following the fix gives the power back', () => {
    const [e] = caps(heldPull);
    expect(e.msg).toMatch(/^The pedal table is closing the throttle: 100% pedal, 40% throttle/);
    expect(e.note).toBeUndefined();
    expect(fixLinks(e.fix).map((l) => l.section)).toEqual(['torque']);
    const m = /Pedal request in the (\d+)% pedal row from ([\d,]+) to ([\d,]+) RPM to (\d+)/.exec(e.fix);
    expect(m, e.fix).not.toBeNull();
    const [row, from, to, value] = m.slice(1).map((x) => Number(x.replace(',', '')));
    const t = table(held);
    const ri = t.y.indexOf(row);
    const z = t.z.map((r, i) => (i !== ri ? r : r.map((v, ci) => (t.x[ci] >= from && t.x[ci] <= to ? value : v))));
    const after = S.buildRig({ preset: 'vq35de', cal: { [PATH]: { ...t, z } } }).pull();
    expect(caps(after)).toEqual([]);
    expect(after.peakHp).toBe(stockPull.peakHp);
  });

  it('LIVE obeys the same table, and logs pedal beside throttle', () => {
    const { rows } = runLive(held, { seconds: 14, pedal: (t) => (t > 5 ? 100 : 0), holdRpm: 5000 });
    const end = rows.slice(-20);
    for (const r of end) {
      expect(r.pedal).toBe(100);
      expect(r.throttle).toBeCloseTo(40, 0);
    }
  });

  it('a pedal curve that ends short of 100% is named too', () => {
    const curve = S.getCal(stock.cal, 'airflow.pedalMap');
    const pull = S.buildRig({ preset: 'vq35de', cal: { 'airflow.pedalMap': { ...curve, z: curve.z.map((v) => v * 0.5) } } }).pull();
    const [e] = caps(pull);
    expect(e.fix).toMatch(/TUNE → AIRFLOW, set Pedal to throttle to 100%/);
    expect(at(pull, 5000).throttle).toBeCloseTo(50, 0);
    expect(pull.peakHp).toBeLessThan(stockPull.peakHp);
  });

  it('a boosted engine short of boost behind the held throttle has one cause, the pedal table', () => {
    const rig = S.buildRig({ preset: 'ej257' });
    const pull = S.buildRig({ preset: 'ej257', cal: { [PATH]: capped(table(rig), 25, 3000) } }).pull();
    expect(caps(pull)).toHaveLength(1);
    const roots = groupByCause(pull.events).map((g) => g.root.type);
    expect(roots[0]).toBe('pedalcap');
    expect(roots).not.toContain('underboost');
  });

  it('an old save without the table reads as it always did, and gets the neutral one', () => {
    const cal = JSON.parse(JSON.stringify(stock.cal));
    delete cal.torque.pedalRequest;
    for (const pedal of [0, 13, 55, 100]) expect(S.throttleTarget(cal, 3300, pedal).target).toBeCloseTo(pedal, 6);
    const up = S.upgradeEcuCalibration(cal);
    for (const pedal of [0, 13, 55, 100]) expect(S.throttleTarget(up, 3300, pedal).target).toBeCloseTo(pedal, 6);
  });
});

describe('the VQ37VHR\'s own cap (EcuTek 370Z guide, section 5.3)', () => {
  const rig = S.buildRig({ preset: 'vq37vhr' });
  const pull = rig.pull();

  it('holds the throttle part shut below about 2,150 RPM with the pedal on the floor, as a note', () => {
    expect(at(pull, 1500).throttle).toBeLessThan(40);
    expect(at(pull, 2000).throttle).toBeLessThan(40);
    expect(at(pull, 2300).throttle).toBe(100);
    const [e] = caps(pull);
    expect(e.note).toBe(true);
    expect(e.fix).toMatch(/left the factory with/);
  });

  it('costs low-speed torque only: opened up, the peak is the same', () => {
    const open = S.buildRig({ preset: 'vq37vhr', cal: { [PATH]: S.neutralPedalRequest(table(rig).x) } }).pull();
    expect(caps(open)).toEqual([]);
    expect(open.peakHp).toBe(pull.peakHp);
    expect(at(open, 2000).torque).toBeGreaterThan(at(pull, 2000).torque + 5);
  });
});
