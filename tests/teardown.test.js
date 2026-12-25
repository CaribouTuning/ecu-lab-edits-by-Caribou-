/**
 * The engine breakdown draws the engine the simulator runs: its slider-crank, its cams, its
 * firing order, and exactly the parts its configuration has.
 */

import { describe, expect, it } from 'vitest';

import { COEFF, cylinderVolumeM3, deriveEngine, ENGINE_PRESETS, pistonMotion } from '../src/sim/index.js';
import { FIRING } from '../src/ui/desk/cutawayParts.jsx';
import { THREE } from '../src/ui/world/gfx.js';
import { makeTeardown } from '../src/ui/world/teardown/model.js';
import { partsOf } from '../src/ui/world/teardown/parts.js';
import { bankFrame, camsOf } from '../src/ui/world/teardown/piping.js';
import { cycleOf, pistonSpeedMs, sliderCrank, teardownPlan, valveMotion } from '../src/ui/world/teardown/plan.js';

const presetOf = (id) => ENGINE_PRESETS.find((q) => q.id === id);
const planOf = (q, more = {}) => teardownPlan(q.engine, { id: q.id, turbo: !!q.induction.turboOn, turbos: q.induction.turbineCount ?? 1, derived: deriveEngine(q.engine), ...more });
/** The first preset of each kind of engine: enough for the slow checks. */
const KINDS = ENGINE_PRESETS.filter((q, i, all) => all.findIndex((o) => ['configuration', 'valvetrain', 'follower', 'crank'].every((k) => o.engine[k] === q.engine[k]) && JSON.stringify(o.engine.lift ?? 0) === JSON.stringify(q.engine.lift ?? 0)) === i);
const model = (p, o = {}) => makeTeardown(p, { detail: 0.6, ...o });
const place = (m, id, i, n = 0) => { const at = new THREE.Matrix4(); m.nodes.filter((q) => q.id === id)[n].mesh.getMatrixAt(i, at); return at; };
const ptOf = (mat) => new THREE.Vector3().setFromMatrixPosition(mat).multiplyScalar(1000);

describe('the crank, rods and pistons', () => {
  it('put the piston where the cycle model has it, at the speed the sim reports', () => {
    const [bore, stroke, cr] = [95.5, 81.4, 10.3]; const r = stroke / 2; const l = r * COEFF.ROD_RATIO;
    const area = (Math.PI * bore * bore) / 4; const swept = area * stroke; const vc = swept / (cr - 1);
    let top = 0; let sum = 0;
    for (let a = 0; a < 360; a += 1) {
      expect(sliderCrank(r, l, a).pin).toBeCloseTo(l + r - (cylinderVolumeM3(a, vc, swept, COEFF.ROD_RATIO) - vc) / area, 6);
      const v = Math.abs(pistonSpeedMs(r, l, a, 6000)); top = Math.max(top, v); sum += v / 360;
    }
    const sim = pistonMotion(stroke, 6000);
    expect(sum).toBeCloseTo(sim.meanSpeedMs, 1);
    expect(top).toBeGreaterThan(sim.meanSpeedMs * 1.5);
  });

  it.each(KINDS.map((q) => [q.id, q]))('%s: every rod is on its own crankpin and every pin on its bore, all the way round', (_id, q) => {
    const p = planOf(q); const m = model(p);
    for (const phi of [0, 77, 215, 400, 613]) {
      m.set({ phi, amount: 0 }); m.refresh();
      p.cyls.forEach((c, i) => {
        const big = ptOf(place(m, 'rods', i)); const a = ((c.pinDeg + phi) * Math.PI) / 180;
        expect(big.y).toBeCloseTo(p.crank * Math.cos(a), 2); expect(big.z).toBeCloseTo(p.crank * Math.sin(a), 2); expect(big.x).toBeCloseTo(c.x, 2);
        // The rod's small end is at the piston pin.
        const small = new THREE.Vector3(0, p.rod / 1000, 0).applyMatrix4(place(m, 'rods', i)).multiplyScalar(1000);
        const pin = ptOf(place(m, 'pistons', i));
        expect(small.distanceTo(pin)).toBeLessThan(0.02);
        expect(pin.length() === 0).toBe(false);
        expect(Math.hypot(pin.y, pin.z)).toBeCloseTo(sliderCrank(p.crank, p.rod, phi - c.fires).pin, 2);
      });
    }
    m.dispose();
  });
});

describe('the firing order', () => {
  it.each(ENGINE_PRESETS.map((q) => [q.id, q]))('%s fires every cylinder once in 720 degrees, evenly', (_id, q) => {
    const p = planOf(q); const at = p.order.map((n) => p.cyls[n - 1].fires);
    expect([...p.order].sort((a, b) => a - b)).toEqual(p.cyls.map((c) => c.n));
    expect(at).toEqual(p.order.map((_, i) => (i * 720) / p.count));
    // At its firing point a cylinder's piston is at the top.
    for (const c of p.cyls) expect(sliderCrank(p.crank, p.rod, 360 + c.fires - c.fires).pin).toBeCloseTo(p.crank + p.rod, 6);
    expect(cycleOf(p.cyls[p.order[1] - 1], 360 + 720 / p.count)).toBeCloseTo(360, 6);
  });
  it('is the order the rest of the app uses where the engine has no other', () => {
    const p = planOf(presetOf('n54'));
    expect(p.order).toEqual(FIRING.I6.order ?? FIRING.I6);
  });
});

describe('the valves and cams', () => {
  it('lift as the gas exchange has them, and move with the phaser', () => {
    const cfg = presetOf('b58-m0').engine; const a = valveMotion(cfg, {}); const b = valveMotion(cfg, { intakeCamAdvanceDeg: 30 });
    expect(a.intake((a.events.ivo + a.events.ivc) / 2)).toBeCloseTo(a.inMax, 3);
    expect(a.intake(a.events.ivc + 5)).toBe(0);
    expect(a.inCentre - b.inCentre).toBeCloseTo(30, 6);
  });

  // The strongest check there is: the lobe as drawn, turned as drawn, touches the follower exactly where the valve's lift puts it.
  it.each(KINDS.filter((q) => q.engine.lift?.type !== 'continuous').map((q) => [q.id, q]))('%s: every lobe holds its follower at the valve\'s lift', (_id, q) => {
    const p = planOf(q); const m = model(p); const g = p.gear; const now = valveMotion(p.cfg, { intakeCamAdvanceDeg: p.vvtIn ? 20 : 0 });
    m.tune(now, { lift: p.liftRange?.max ?? null });
    const cams = camsOf(p); const ids = g.type === 'pushrod' || g.type === 'rocker' ? ['cams'] : ['camsIn', 'camsEx', 'deac'];
    for (const phi of [40, 130, 470, 655]) {
      m.set({ phi, amount: 0 }); m.refresh();
      /** Every point of the cams' metal now, mm. */
      const metal = m.nodes.filter((n) => ids.includes(n.id)).map((n) => { const at = new THREE.Matrix4(); n.mesh.getMatrixAt(0, at); const v = new THREE.Vector3(); const pos = n.mesh.geometry.attributes.position; return Array.from({ length: pos.count }, (_, i) => v.fromBufferAttribute(pos, i).applyMatrix4(at).multiplyScalar(1000).toArray()); }).flat();
      for (const c of p.cyls) for (const side of ['in', 'ex']) {
        const v = p.valves[side]; const lift = (side === 'in' ? now.intake : now.exhaust)(cycleOf(c, phi)); const f = bankFrame(p, c.bank); const k = p.banks[c.bank];
        const x = c.x + k.flip * (v.xs[0] + (p.bucketSwitch && side === 'in' ? 7.6 * p.S : 0));
        const cam = cams.find((q2) => q2.b === -1 || (q2.b === c.bank && (q2.side === side || q2.side === 'both')));
        const wide = (g.type !== 'bucket' ? 6 : p.bucketSwitch && side === 'in' ? 3.2 : 7) * p.S;
        const near = metal.filter((q3) => Math.abs(q3[0] - x) < wide && Math.hypot(q3[1] - cam.y, q3[2] - cam.z) < 34 * p.S);
        expect(near.length).toBeGreaterThan(20);
        if (g.type === 'bucket') {
          const down = new THREE.Vector3(0, -Math.cos((v.lean * Math.PI) / 180), -Math.sin((v.lean * Math.PI) / 180)).transformDirection(f);
          const reach = Math.max(...near.map(([, y, z]) => (y - cam.y) * down.y + (z - cam.z) * down.z));
          expect(Math.abs(reach - g.base - lift)).toBeLessThan(0.35);
        } else {
          let roller;
          if (g.type === 'pushrod') { const e = lift / g.ratio; roller = new THREE.Vector3(0, g.camU + g.base + g.roll + e, g.camW); } else if (g.type === 'finger') {
            // The finger swings about its pivot: turn the roller with it.
            const s = side === 'in' ? 1 : -1; const [ru, rw] = g[side].roller; const [pu, pw] = g[side].pivot; const t = (-s * lift) / g.pivot;
            roller = new THREE.Vector3(0, ru - pu, rw - pw).applyAxisAngle(new THREE.Vector3(1, 0, 0), t); roller.y += pu; roller.z += pw;
          } else continue;
          roller.applyMatrix4(f);
          const gap = Math.min(...near.map(([, y, z]) => Math.hypot(y - roller.y, z - roller.z)));
          expect(Math.abs(gap - g.roll)).toBeLessThan(0.8);
        }
      }
    }
    m.dispose();
  }, 30000);
});

describe('the parts', () => {
  it.each(ENGINE_PRESETS.map((q) => [q.id, q]))('%s builds every part in its list and nothing else, light enough for a phone', (_id, q) => {
    const p = planOf(q); const m = model(p); const listed = partsOf(p).map((x) => x.id);
    expect(new Set(m.nodes.map((n) => n.id))).toEqual(new Set(listed));
    expect(new Set(listed).size).toBe(listed.length);
    for (const amount of [0, 0.5, 1]) {
      m.set({ phi: 123, amount }); m.refresh();
      for (const n of m.nodes) {
        const g = n.mesh.geometry.attributes;
        expect(Object.keys(g).sort()).toEqual(['color', 'normal', 'position']);
        if (!amount) expect([...g.position.array, ...g.normal.array].every(Number.isFinite), n.id).toBe(true);
        expect([...n.mesh.instanceMatrix.array].every(Number.isFinite), n.id).toBe(true);
      }
    }
    const s = m.stats(); expect(s.draws).toBeLessThanOrEqual(60); expect(s.tris).toBeLessThan(250000);
    // One of each kind of thing the configuration says, and none it does not.
    const has = (id) => listed.includes(id); const e = q.engine; const ohv = e.valvetrain === 'ohv';
    expect(has('pushrods')).toBe(ohv); expect(has('lifters')).toBe(ohv); expect(has('phasers')).toBe(p.vvtIn || p.vvtEx);
    expect(has('hpfp')).toBe(e.injection === 'direct'); expect(has('turbine')).toBe(!!q.induction.turboOn); expect(has('vvelCams')).toBe(e.lift?.type === 'continuous');
    expect(has('deac')).toBe(!!e.deac?.cylinders?.length); expect(has('mainCaps')).toBe(p.kind !== 'H');
    const many = (id) => partsOf(p).find((x) => x.id === id)?.qty;
    for (const id of ['pistons', 'rods', 'rings', 'pins', 'intakeValves', 'exhaustValves', 'springs', 'headBolts', 'mainShells', 'rodShells', 'plugs', 'injectors']) expect(m.nodes.filter((n) => n.id === id).reduce((t, n) => t + n.mesh.count, 0), id).toBe(many(id));
    // Every figure reads as a number.
    const point = { rpm: 6000, map: 98, timing: 25, peakPressure: 70, egt: 800, pw: 8, duty: 60, fuelMass: 40 };
    for (const part of partsOf(p)) for (const [, v] of part.figures({ plan: p, phi: 100, cyl: 2, rpm: 6000, point, motion: p.motion, pressure: () => 12, shut: false })) expect(v, part.id).not.toMatch(/NaN|undefined|Infinity/);
    m.dispose();
  }, 30000);

  it('gives an engine with a throttle for each cylinder six of them, and a belt where the engine has one', () => {
    const q = presetOf('n54'); const p = planOf({ ...q, id: 'x', engine: { ...q.engine, throttles: 6, timingDrive: 'belt', injection: 'port', follower: 'flat' } });
    const m = model(p);
    expect(m.nodes.filter((n) => n.id === 'throttles').map((n) => n.mesh.count)).toEqual([6, 6]);
    expect(partsOf(p).find((x) => x.id === 'chain')?.name).toBe('Timing belt');
    m.dispose();
  });

  it('shows only what is asked for, and nothing inside an engine that is shut', () => {
    const m = model(planOf(presetOf('n54'))); const all = m.nodes.length; const shutDraws = m.stats().draws;
    expect(shutDraws).toBeLessThan(all / 2);
    m.filter(new Set(['rotating'])); expect(m.nodes.filter((n) => n.mesh.visible).every((n) => n.system === 'rotating')).toBe(true);
    m.filter(null); m.set({ amount: 0.4 }); expect(m.stats().draws).toBe(all);
    m.dispose();
  });
});
