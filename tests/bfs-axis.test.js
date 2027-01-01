/**
 * Nissan's load axis (src/sim/ecu/loadAxis.js): spark and mixture read by base fuel schedule, the
 * pulse K × airflow ÷ engine speed gives, so K and the injector scaling move the load every table
 * is read by. Built through the app's own store, as TUNE's layout switch does it.
 */
import { describe, expect, it } from 'vitest';

import { inFixOrder } from '../src/ui/components/fixOrder.js';
import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { engineOutgrowsTables, extendAxes, layoutSwitch, movedLoadAxis, rescaleAxis } from '../src/ui/state/layoutSwitch.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { tablesFit } from '../src/ui/state/savedBench.js';
import { at, runLive } from './ecuHarness.js';
import { advice, enterSheet, pull, round, setCal } from './guidedPlayer.js';

const field = /** @type {(st: any, f: string, value: any) => any} */ ((st, f, value) => reducer(st, { type: ACTIONS.SET_BUILD_FIELD, field: f, value }));
const preset = /** @type {(id: string) => any} */ ((id) => reducer(makeInitialState(), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById(id)) }));
const nissan = /** @type {(st: any) => any} */ ((st) => reducer(st, layoutSwitch(st, S.NISSAN_LAYOUT_ID)));
const injectors = (/** @type {any} */ st, /** @type {number} */ cc) => enterSheet(field(st, 'injIdx', S.INJECTOR_OPTS.findIndex((o) => o.cc === cc)), cc);
const problems = (/** @type {any} */ p) => p.events.filter((/** @type {any} */ e) => !e.note).map((/** @type {any} */ e) => e.type);
/** The largest difference between two pulls in one channel. */
const apart = (/** @type {any} */ a, /** @type {any} */ b, /** @type {string} */ k) => Math.max(...a.points.map((/** @type {any} */ p, /** @type {number} */ i) => Math.abs(p[k] - b.points[i][k])));

describe('base fuel schedule arithmetic', () => {
  it('is K times the air over what the injector flows, and scales as NIStune\'s and UpRev\'s sums do', () => {
    const gas = S.OCTANE_OPTS[1];
    const one = S.bfsMsPerG(315, gas);
    // 1 g of air needs 1/14.7 g of fuel; 315 cc/min of it is 315 × density / 60000 g a ms.
    expect(one).toBeCloseTo(60000 / (gas.stoich * gas.density * 315), 9);
    // NIStune's worked example: 370 to 550 cc takes K from 21,475 to 14,447.
    expect((21475 * S.bfsMsPerG(550, gas)) / S.bfsMsPerG(370, gas)).toBeCloseTo(14447, 0);
    expect(S.bfsMsPerG(S.kFuelledCc(315, 110), gas)).toBeCloseTo(one * 1.1, 9);
  });

  it('stock full throttle on a VQ35DE is a pulse of 10 to 13 ms, the figure the log shows and the tables are read by', () => {
    const st = nissan(preset('vq35de'));
    const p = at(pull(st), 5000);
    expect(p.bfs).toBeGreaterThan(10);
    expect(p.bfs).toBeLessThan(13);
    expect(p.commandedTiming).toBeCloseTo(S.readTable(st.tune.timing, st.tune.layout.timing, 5000, p.bfs), 1);
  });
});

describe('moving a tune onto the Nissan rows', () => {
  it.each(S.NISSAN_BFS_PRESETS)('%s: the stock engine makes the same power with a clean log and nothing marked', (id) => {
    const before = preset(id);
    const after = nissan(before);
    expect(after.tune.layout.timing).toMatchObject({ loadUnit: 'ms' });
    expect(after.tune.timing).toHaveLength(16);
    // The VE table keeps its own breakpoints.
    expect(after.tune.layout.ve).toEqual(before.tune.layout.ve);
    const [a, b] = [pull(before), pull(after)];
    // 16 rows against 28: the timing between breakpoints reads a little differently (under 1%).
    expect(Math.abs(a.peakHp - b.peakHp)).toBeLessThanOrEqual(2);
    expect(problems(b)).toEqual([]);
    expect(problems(pull(after, 40))).toEqual([]);
    const adv = advice(after, b);
    expect([adv.overAdvanced.length, adv.pastMbt.length]).toEqual([0, 0]);
  });

  it('keeps an edited tune the same at the same operating points, there and back, and undoes', () => {
    let st = preset('vq35de');
    st = reducer(st, { type: ACTIONS.SET_TABLE, table: 'timing', value: st.tune.timing.map((/** @type {number[]} */ r) => r.map((v) => v - 6)) });
    const ms = nissan(st);
    const back = reducer(ms, layoutSwitch(ms, 'engine'));
    for (const load of [100, 60, 30]) {
      const was = pull(st, load);
      for (const moved of [ms, back]) {
        const now = pull(moved, load);
        // 1.5 before these engines fuelled from the MAF: BFS is now read off it, a tenth further on.
        expect(apart(was, now, 'commandedTiming')).toBeLessThanOrEqual(1.6);
        expect(apart(was, now, 'afrCommanded')).toBeLessThan(0.4);
      }
    }
    const undone = reducer(ms, { type: ACTIONS.UNDO });
    expect(undone.tune.timing).toEqual(st.tune.timing);
    expect(undone.tune.layout).toEqual(st.tune.layout);
  });

  it('keeps it the same when K had been moved first', () => {
    let st = setCal(preset('vq35hr'), 'injector.kFuelPct', 90);
    st = nissan(st);
    const back = reducer(st, layoutSwitch(st, 'engine'));
    expect(apart(pull(st), pull(back), 'commandedTiming')).toBeLessThan(1);
  });

  it('survives a save, and is offered to no other engine\'s tables by default', () => {
    const st = nissan(preset('vq35de'));
    const loaded = JSON.parse(JSON.stringify(st.tune));
    expect(tablesFit(loaded)).toBe(true);
    expect(pull({ ...st, tune: loaded }).peakHp).toBe(pull(st).peakHp);
    expect(preset('vq35de').tune.layout.timing.loadUnit).toBe('kPa');
    expect(S.ecuHardwareOf(preset('ls1').build).nissanK).toBeUndefined();
  });
});

describe('the lesson: scaling the injectors moves the load, and the load moves the timing', () => {
  const stock = nissan(preset('vq35de'));
  const stockPull = pull(stock);
  const big = injectors(stock, 550);
  const bigPull = pull(big);

  it('bigger injectors, scaled right: the fuel is right and every load reads a lower row, so full throttle gets part-throttle timing', () => {
    const [was, now] = [at(stockPull, 5000), at(bigPull, 5000)];
    expect(now.bfs / was.bfs).toBeCloseTo(315 / 550, 2);
    expect(now.commandedTiming).toBeGreaterThan(was.commandedTiming + 3);
    expect(now.afrCommanded).toBeGreaterThan(was.afrCommanded + 1);
    expect(now.afr / now.afrCommanded).toBeCloseTo(1, 1);
    expect(problems(bigPull)).toContain('knock');
    // On manifold pressure rows the same parts change nothing.
    const kpa = preset('vq35de');
    expect(at(pull(injectors(kpa, 550)), 5000).commandedTiming).toBeCloseTo(at(pull(kpa), 5000).commandedTiming, 0);
  });

  it('the log names the moved axis first, and the one press it asks for puts every point back', () => {
    // As the log shows it: in working order, setup before the knock it causes.
    const first = inFixOrder(bigPull.events)[0];
    expect(first.type).toBe('loadaxis');
    expect(first.msg).toMatch(/reads 43% lower/);
    expect(first.fix).toMatch(/On TUNE → SPARK, press Rescale the load axis/);
    const cells = JSON.stringify([big.tune.timing, big.tune.afr]);
    const fixed = reducer(big, rescaleAxis(big));
    expect(JSON.stringify([fixed.tune.timing, fixed.tune.afr])).toBe(cells);
    expect(movedLoadAxis(fixed)).toBeNull();
    const p = pull(fixed);
    expect(problems(p)).toEqual([]);
    expect(apart(stockPull, p, 'commandedTiming')).toBeLessThan(0.2);
    // And undo gives the old rows back.
    expect(reducer(fixed, { type: ACTIONS.UNDO }).tune.layout).toEqual(big.tune.layout);
  });

  it('raising K does the opposite, scales the fuel, and the log asks for K back', () => {
    const p = pull(setCal(stock, 'injector.kFuelPct', 120));
    const [was, now] = [at(stockPull, 3000), at(p, 3000)];
    expect(now.bfs / was.bfs).toBeCloseTo(1.2, 2);
    expect(now.commandedTiming).toBeLessThanOrEqual(was.commandedTiming);
    expect(now.afr).toBeLessThan(was.afr - 1.5);
    const e = p.events.find((/** @type {any} */ x) => x.type === 'injscale');
    expect(e.fix).toMatch(/set K fuel multiplier back to 100%/);
    expect(p.events.some((/** @type {any} */ x) => x.type === 'loadaxis')).toBe(false);
  });

  it('K raised for E85 the ECU is not told about fuels the engine right, moves the load, and is not called a mistake', () => {
    const e85 = S.FUEL_CHOICES.findIndex((o) => o.stoich < 12 && !(/** @type {any} */ (o).flex));
    const [gas, eth] = [S.OCTANE_OPTS[1], S.FUEL_CHOICES[e85]];
    const k = Math.round((1000 * gas.stoich * gas.density) / (eth.stoich * eth.density)) / 10;
    let st = field(field(stock, 'octaneIdx', e85), 'injIdx', S.INJECTOR_OPTS.findIndex((o) => o.cc === 550));
    st = setCal(setCal(field(st, 'ecuInjectorCc', 550), 'config.stoichMode', 'gasoline'), 'injector.kFuelPct', k);
    const p = pull(st);
    const q = at(p, 4000);
    expect(q.afr / q.afrCommanded).toBeCloseTo(1, 1);
    expect(q.bfs / at(stockPull, 4000).bfs).toBeCloseTo((315 / 550) * (k / 100) * (q.maf / at(stockPull, 4000).maf), 2);
    expect(p.events.map((/** @type {any} */ e) => e.type)).toContain('loadaxis');
    expect(p.events.filter((/** @type {any} */ e) => ['injscale', 'fueltype'].includes(e.type))).toEqual([]);
  });

  it('shows K as the tuning tools do, where the stock constant is known', () => {
    expect(S.shownK('vq35hr', { stockCc: 315, ecuInjectorCc: 315, kFuelPct: 100 })).toBe(26806);
    // An HP Academy thread's own sum for a 335 to 384 change: 23,385.
    expect(S.shownK('vq35hr', { stockCc: 335, ecuInjectorCc: 384, kFuelPct: 100 })).toBe(23385);
    expect(S.shownK('vq35de', { stockCc: 315, ecuInjectorCc: 315, kFuelPct: 100 })).toBeNull();
  });

  it('a wrong air meter moves the load too: it reads low, so the ECU looks up a lower load', () => {
    const p = pull(field(stock, 'mafScalar', stock.build.mafScalar * 0.85));
    expect(at(p, 5000).bfs / at(stockPull, 5000).bfs).toBeCloseTo(0.85, 2);
    expect(at(p, 3000).commandedTiming).toBeGreaterThan(at(stockPull, 3000).commandedTiming);
  });

  it('LIVE reads the same rows as the pull', () => {
    const live = (/** @type {any} */ st) => {
      const rig = S.buildRig({ preset: 'vq35de', build: st.build, layout: st.tune.layout });
      return runLive({ ...rig, liveCfg: (aux = {}) => ({ ...rig.liveCfg(aux), ve: st.tune.ve, timing: st.tune.timing, afr: st.tune.afr, layout: st.tune.layout }) }, { seconds: 12, pedal: (t) => (t > 5 ? 100 : 0), holdRpm: 4000 }).rows.slice(-10);
    };
    const [a, b] = [live(stock), live(big)];
    const mean = (/** @type {any[]} */ rows, /** @type {string} */ k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
    expect(mean(b, 'bfs') / mean(a, 'bfs')).toBeCloseTo(315 / 550, 1);
    expect(mean(b, 'lambdaTarget')).toBeGreaterThan(mean(a, 'lambdaTarget') + 0.08);
  });
});

describe('boost on the Nissan rows', () => {
  it('a turbo gets rows for its boost, the old cells untouched', () => {
    const st = nissan(preset('vq35de'));
    const turbo = field(field(st, 'turboOn', true), 'boostCurve', [0, 3, 6, 6, 6, 6, 6, 6]);
    expect(engineOutgrowsTables(turbo)).toBe(false);
    const [was, now] = [st.tune.layout.timing.load, turbo.tune.layout.timing.load];
    expect(now[0]).toBeGreaterThan(was[0]);
    expect(now.slice(-16)).toEqual(was);
    expect(turbo.tune.timing.slice(-16)).toEqual(st.tune.timing);
    expect(extendAxes(turbo).layout).toEqual(turbo.tune.layout);
  });

  it('a player who does only what the log and TUNE say finishes a turbo VQ35DE clean, rescaling the axis on the way', () => {
    process.env.GUIDED_FULL_ONLY = '1';
    try {
      let st = nissan(preset('vq35de'));
      st = field(field(st, 'turboOn', true), 'boostCurve', [0, 2.4, 6, 6, 6, 6, 6, 6]);
      st = field(st, 'mods', { ...st.build.mods, intercooler: true });
      const path = [];
      for (let i = 0; i < 12; i += 1) {
        const r = round(st);
        if (!r.did.length) break;
        path.push(r.did.join(', ')); st = r.st;
      }
      const p = pull(st);
      expect(path).toContain('load axis rescaled');
      expect(problems(p), path.join(' | ')).toEqual([]);
      expect(p.peakHp).toBeGreaterThan(280);
    } finally { delete process.env.GUIDED_FULL_ONLY; }
  }, 300_000);
});
