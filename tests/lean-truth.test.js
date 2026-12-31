import { describe, expect, it, vi } from 'vitest';
import { buildRig } from '../src/sim/index.js';
import { leanKnocksSooner } from '../src/sim/knock.js';

vi.setConfig({ testTimeout: 120000 });

const flat = (t, v) => t.map((r) => r.map(() => v));
const times = (t, k) => t.map((r) => r.map((v) => v * k));

/** The knock limit near 4000 RPM at full throttle with one mixture in every FUEL cell. */
function limitAt(preset, afr) {
  const rig = buildRig({ preset });
  rig.tables.afr = flat(rig.tables.afr, afr);
  return rig.pull().points.find((p) => p.rpm >= 4000).threshold;
}

describe('what the log says about a lean mixture is what the engine does', () => {
  it('the advice and the physics agree which mixture knocks sooner', () => {
    for (const id of ['vq35de']) {
      const best = limitAt(id, 12.0);
      expect(limitAt(id, 13.2), id).toBeLessThan(best);
      expect(leanKnocksSooner(13.2, 12.0)).toBe(true);
      expect(limitAt(id, 14.7), id).toBeGreaterThan(best);
      expect(leanKnocksSooner(14.7, 12.0)).toBe(false);
    }
  });

  it('a stoichiometric target under load is never a clean pull on a port-injected engine', () => {
    for (const [id, severity] of /** @type {[string, number][]} */ ([['vq35de', 1], ['ej257', 2]])) {
      const rig = buildRig({ preset: id });
      rig.tables.afr = flat(rig.tables.afr, 14.7);
      const lean = rig.pull().events.filter((e) => e.type === 'lean');
      expect(lean.length, id).toBe(1);
      expect(lean[0].severity, id).toBe(severity);
      expect(lean[0].fix, id).toMatch(/TUNE → FUEL, richen/);
      expect(lean[0].fix, id).toMatch(/Leave the VE table alone/);
    }
  });

  it('factory targets stay clear of that entry (all seventeen were run when it was written)', () => {
    for (const id of ['vq35hr', 'b58-m0', 'ej257']) expect(buildRig({ preset: id }).pull().events.filter((e) => e.type === 'lean'), id).toEqual([]);
  });

  it('knock on a boosted engine names the spark, and lean only where lean is the reason', () => {
    const rig = buildRig({ preset: 'ea888-gti' });
    rig.tables.timing = rig.tables.timing.map((r) => r.map((v) => v + 5));
    const knock = rig.pull().events.find((e) => e.type === 'knock');
    expect(knock.cause).toMatch(/of commanded spark where this charge knocks past/);
    // Its factory table holds stoichiometric on purpose: that did not start the knock.
    expect(knock.cause).not.toMatch(/leaner than/);
  });

  it('a VE table bent to hide a wrong MAF scalar is found out, with both halves of the fix', () => {
    // On an ECU with a VE table: a stock Nissan's has none.
    const VE_ECU = { 'config.airModel': 'blend' };
    const rig = buildRig({ preset: 'vq35de', cal: VE_ECU, build: { mafScalar: 1.1 } });
    rig.tables.ve = times(rig.tables.ve, 0.9);
    const maf = rig.pull().events.find((e) => e.type === 'maf');
    expect(maf.msg).toMatch(/the VE table is covering/);
    expect(maf.msg).not.toMatch(/running rich/);
    expect(maf.fix).toMatch(/runs about \d+% lean\. Raise the VE table/);
    // Injectors the ECU was never told about are not the VE table's doing.
    const inj = buildRig({ preset: 'vq35de', cal: VE_ECU, build: { mafScalar: 0.9, injIdx: 1 } }).pull().events.find((e) => e.type === 'maf');
    expect(inj.msg).not.toMatch(/covering|running lean/);
    // The scalar alone leaves it lean, as the entry warns.
    const half = buildRig({ preset: 'vq35de', cal: VE_ECU });
    half.tables.ve = times(half.tables.ve, 0.9);
    expect(half.pull().events.some((e) => e.type === 'missedmix' && /leaner/.test(e.msg))).toBe(true);
  });
});

describe('a protection that took the boost out', () => {
  it('leaves the MAF as the thing to fix on a GTI with an intake, not the turbine', async () => {
    const { customerCar } = await import('../src/ui/career/cars.js');
    const { pullInputs } = await import('../src/ui/state/pullInputs.js');
    const S = await import('../src/sim/index.js');
    const types = (mafScalar) => {
      const s = customerCar({ preset: 'ea888-gti', build: (b) => ({ mods: { ...b.mods, intake: true } }) });
      if (mafScalar) s.build.mafScalar = mafScalar;
      return S.simulateSweep(pullInputs(s).args).events.map((e) => e.type);
    };
    const wrong = types();
    expect(wrong).toContain('maf');
    expect(wrong).toContain('leanprot');
    expect(wrong).not.toContain('backpressure');
    expect(types(1.21)).not.toContain('backpressure');
  });
});
