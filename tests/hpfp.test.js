/**
 * The cam-driven high-pressure pump of a direct-injected engine (src/sim/ecu/highPressurePump.js):
 * stock engines have room, ethanol and boost run it out where the cylinders are fullest, a bigger
 * plunger or a port kit cures it, and the log names it and nothing else.
 */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { FIX_STEPS } from '../src/ui/components/fixOrder.js';
import { runLive } from './ecuHarness.js';

const DIRECT = S.ENGINE_PRESETS.filter((p) => p.engine.injection === 'direct').map((p) => p.id);
const cc = (n) => S.INJECTOR_OPTS.findIndex((o) => o.cc === n);
const stockOf = (id) => S.applyPreset(S.presetById(id));

/** A tuner's build: E85, more boost, the factory torque limit lifted, a tank pump with room. */
function tuned(id, { psi, octaneIdx = 3, build = {}, cal = {}, richest = 14.7 }) {
  const p = stockOf(id);
  const rig = S.buildRig({
    preset: id,
    build: { octaneIdx, boostCurve: p.boostCurve.map((b) => (b ? psi : 0)), fuelSystem: { regulator: 'return', basePressureKpa: 300, pumpIdx: 4 }, ...build },
    cal: {
      'torque.limitByRpm': S.curve(p.ecu.torque.limitByRpm.x, () => 3000), 'torque.limitByGear': S.curve(p.ecu.torque.limitByGear.x, () => 3000),
      ...cal,
    },
  });
  // The mixture a tuner runs on boost, where the maker's own is lambda 1.
  rig.tables.afr = rig.tables.afr.map((r) => r.map((v) => Math.min(v, richest)));
  return rig;
}
/** The engine with nothing stepping in, so the wall itself is what is measured. */
const BARE = { 'protect.leanEnabled': false, 'protect.fuelPressEnabled': false };
const pointsAt = (rig, rpms) => rpms.map((rpm) => S.simulateSweep({ ...rig.pullArgs(100), onlyRpm: rpm }).points[0]);
const pump = (hpfp) => ({ fuelSystem: { regulator: 'return', basePressureKpa: 300, pumpIdx: 4, hpfp } });

describe('the pump itself', () => {
  const b58 = S.FACTORY_DIRECT_PUMPS['b58-m0'];
  it('moves the volume its plunger, lift and lobes sweep', () => {
    // Published for the B58: 9.0 mm x 4.998 mm x 3 lobes is 0.954 cc a turn.
    expect(b58.ccPerRev).toBeCloseTo(0.954, 2);
    expect(S.FACTORY_DIRECT_PUMPS['b58-m1'].ccPerRev).toBeCloseTo(1.178, 2);
  });
  it('gives Bosch\'s 85-90% at 200 bar, less at more pressure and at less speed', () => {
    expect(S.pumpVolumetricEff(200, 2000)).toBeGreaterThan(0.85);
    expect(S.pumpVolumetricEff(200, 2000)).toBeLessThan(0.93);
    expect(S.pumpVolumetricEff(350, 2000)).toBeLessThan(S.pumpVolumetricEff(200, 2000));
    expect(S.pumpVolumetricEff(200, 750)).toBeLessThan(S.pumpVolumetricEff(200, 3000));
  });
  const at = (wantCc, rpm = 3000) => S.highPressureRail({ pump: b58, rpm, mapKpa: 200, cyl: 6, cc: 650, wantCc });
  it('holds its target while it can, and settles where supply meets demand once it cannot', () => {
    const ok = at(0.1);
    expect(ok.bar).toBe(ok.targetBar); expect(ok.limited).toBe(false);
    const out = at(0.2);
    expect(out.limited).toBe(true); expect(out.bar).toBeLessThan(0.5 * out.targetBar);
    // What the injectors pass at that pressure, open for all of the window, is what the pump moves.
    const passed = 6 * out.maxOpenMs * (650 / 60000) * out.flowScale;
    expect(passed).toBeCloseTo(b58.ccPerRev * S.pumpVolumetricEff(out.bar, 1500), 3);
  });
  it('asks a low rail at idle and the full one at full load', () => {
    expect(S.railTargetBar(b58, 35)).toBeLessThan(60);
    expect(S.railTargetBar(b58, 100)).toBe(200);
  });
});

describe('stock engines', () => {
  it('knows the pump of every direct-injected factory engine', () => {
    expect(DIRECT.length).toBeGreaterThan(8);
    for (const id of DIRECT) expect(S.FACTORY_DIRECT_PUMPS[id], id).toBeTruthy();
  });
  for (const id of DIRECT) {
    it(`${id}: has room at full throttle on its own tune`, () => {
      for (const p of pointsAt(S.buildRig({ preset: id }), [1500, 3000, 5000])) {
        expect(p.hpRail, `${id} ${p.rpm}`).toBe(p.hpTarget);
        expect(p.hpfpPct, `${id} ${p.rpm}`).toBeLessThan(80);
        expect(p.injDeg, `${id} ${p.rpm}`).toBeLessThan(S.DIRECT_WINDOW_DEG);
      }
    }, 120000);
  }
  it('a port-injected engine has none of it', () => {
    const [p] = pointsAt(S.buildRig({ preset: 'vq35de' }), [4000]);
    expect(p.hpRail).toBeUndefined(); expect(p.hpfpLimited).toBeUndefined();
  }, 60000);
});

describe('E85 and more boost', () => {
  const builds = {
    'b58-m0': { psi: 18, build: { injIdx: cc(1300), ecuInjectorCc: 1300 } },
    'ea888-r': { psi: 28, richest: 12.6, build: { compressorIdx: 2, injIdx: cc(1300), ecuInjectorCc: 1300 } },
    n54: { psi: 15, build: { injIdx: cc(1300), ecuInjectorCc: 1300 } },
  };
  for (const id of Object.keys(builds)) {
    it(`${id}: runs out at peak torque and is back by the redline; a bigger pump or a port kit cures it`, () => {
      const b = builds[id]; const mid = id === 'ea888-r' ? 5400 : 4200;
      const [m, top] = pointsAt(tuned(id, { ...b, cal: BARE }), [mid, 6800]);
      expect(m.hpfpLimited, JSON.stringify([m.hpfpPct, m.map])).toBe(true);
      expect(m.hpRail).toBeLessThan(0.6 * m.hpTarget);
      expect(m.afr).toBeGreaterThan(m.afrCommanded * 1.03);
      // It is the pump: neither the injectors nor the pump in the tank.
      expect(m.fuelLimited).toBe(false); expect(m.fuelStarved).toBe(false);
      expect(top.hpfpPct).toBeLessThan(m.hpfpPct);
      const [big] = pointsAt(tuned(id, { ...b, build: { ...b.build, ...pump('big') }, cal: BARE }), [mid]);
      expect(big.hpRail).toBe(big.hpTarget); expect(big.afr / big.afrCommanded).toBeLessThanOrEqual(m.afr / m.afrCommanded);
      const [kit] = pointsAt(tuned(id, { ...b, build: { ...b.build, portKit: { injIdx: cc(1300), ecuInjectorCc: 1300 } }, cal: BARE }), [mid]);
      expect(kit.hpRail).toBe(kit.hpTarget); expect(kit.hpfpPct).toBeLessThan(0.7 * m.hpfpPct);
    }, 150000);
  }
  it('on pump gas the same B58 boost still fits its pump', () => {
    const [p] = pointsAt(tuned('b58-m0', { ...builds['b58-m0'], octaneIdx: 1, cal: BARE }), [4200]);
    expect(p.hpfpLimited).toBe(false);
  }, 60000);
  it('the log names the high-pressure pump and its cures, not the VE table or the tank', () => {
    const pull = tuned('b58-m0', builds['b58-m0']).pull(100);
    const ev = pull.events.find((e) => e.type === 'hprail');
    expect(ev.msg).toMatch(/High-pressure fuel pump out of flow/);
    for (const cure of [/an upgraded high-pressure pump/, /port injection kit/, /less ethanol/, /less boost/]) expect(ev.fix).toMatch(cure);
    expect(pull.events.some((e) => e.type === 'rail' || e.type === 'fuel')).toBe(false);
    const lean = pull.events.find((e) => e.type === 'leanprot' && e.rpmStart < 4000);
    expect(lean.fix).toMatch(/high-pressure fuel pump ran out/); expect(lean.fix).not.toMatch(/raise the VE cells/);
    expect(FIX_STEPS.some((s) => s.types.includes('hprail'))).toBe(true);
    // And the run that hit the wall teaches the VE table nothing.
    expect(S.missedMixCause([{ afr: 16, afrCommanded: 14.7, hpfpLimited: true }])).toBe('hpfp');
  }, 150000);
  it('LIVE logs the rail against its target, and sets P0087 when the pump loses it', () => {
    const live = runLive(tuned('b58-m0', { ...builds['b58-m0'], cal: { 'protect.leanEnabled': false } }), { seconds: 14, pedal: (t) => (t > 5 ? 100 : 0), holdRpm: 3500 });
    expect(Math.min(...live.rows.filter((r) => r.hpTarget > 150).map((r) => r.hpRail / r.hpTarget))).toBeLessThan(0.6);
    expect(live.state.ecu.dtc.codes.P0087).toBeTruthy();
    expect(S.LOG_CHANNELS.filter((c) => c.direct).map((c) => c.id)).toEqual(['hpRail', 'hpTarget', 'hpfpPct']);
  }, 150000);
});

describe('old saves', () => {
  it('a fuel system saved before this part has the stock pump', () => {
    const cfg = stockOf('b58-m0').engineConfig;
    const old = S.ecuHardwareOf({ engineConfig: cfg, octaneIdx: 1, presetId: 'b58-m0', fuelSystem: { regulator: 'return', basePressureKpa: 300, pumpIdx: 2 } });
    expect(S.hpfpIdxOf(old.fuelSystem)).toBe(0);
    expect(old.directPump.ccPerRev).toBeCloseTo(0.954, 2);
    // No preset id at all: sized for the engine, never missing.
    expect(S.ecuHardwareOf({ engineConfig: { ...cfg, factoryFuelPlan: undefined }, octaneIdx: 1 }).directPump.ccPerRev).toBeGreaterThan(1);
  });
});
