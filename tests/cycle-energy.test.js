/**
 * The closed cycle's first law (src/sim/cycle.js): energy closes, the step is fine enough, and a
 * cycle with no fire in it is an isentropic compression.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { COEFF } from '../src/sim/coefficients.js';
import { runCycle } from '../src/sim/cycle.js';
import { cvOf, freshCharge, gasOf } from '../src/sim/gasProps.js';
import { heatReleasedShare, productsPerKgCharge } from '../src/sim/thermo.js';

const KEPT = { ...COEFF };
afterEach(() => { Object.assign(COEFF, KEPT); });

const FUEL = { stoich: 14.7, lhv: 44e6 };
const swept = 5.8e-4;
const at = (over = {}) => {
  const compression = over.compression ?? 10.3;
  const phi = over.phi ?? 1.15;
  const clearance = swept / (compression - 1);
  const trappedMassKg = 6.6e-4;
  const fuelKg = (0.95 * trappedMassKg * phi) / (phi + 14.7);
  return {
    rpm: 5000, sparkBtdc: 24, trappedPa: 1.2e5, trappedK: 334, trappedMassKg,
    heatJ: fuelKg * FUEL.lhv * heatReleasedShare(phi, FUEL), clearanceM3: clearance, sweptM3: swept, rodRatio: 3.5,
    ivcAbdc: 45, evoAtdc: 140, burnDeg: 54, boreM: 0.0955, strokeM: 0.081, octaneNumber: 91, residualFrac: 0.05,
    products: productsPerKgCharge(phi, FUEL), ...over,
  };
};
const CASES = {
  'full throttle at 5000 RPM': at(),
  'light load at 2000 RPM': at({ rpm: 2000, trappedPa: 4.2e4, trappedK: 420, trappedMassKg: 1.8e-4, heatJ: 380, burnDeg: 69, sparkBtdc: 34, residualFrac: 0.17, phi: 1 }),
  'boost, spark late': at({ rpm: 3000, trappedPa: 2.2e5, trappedMassKg: 1.2e-3, heatJ: 2900, burnDeg: 44, sparkBtdc: 2 }),
};

describe('the closed cycle', () => {
  it('closes energy: work, wall heat, gas lost and the gas\'s own energy add up to the heat', () => {
    for (const [name, input] of Object.entries(CASES)) {
      const { energy: e } = runCycle(input);
      expect((e.work + e.wall + e.left + e.gas) / e.heat, name).toBeGreaterThan(0.99);
      expect((e.work + e.wall + e.left + e.gas) / e.heat, name).toBeLessThan(1.01);
    }
  });

  it('halving the step moves indicated work by less than half a percent', () => {
    for (const [name, input] of Object.entries(CASES)) {
      COEFF.CYCLE_STEP_DEG = KEPT.CYCLE_STEP_DEG;
      const whole = runCycle(input).imepGrossPa;
      COEFF.CYCLE_STEP_DEG = KEPT.CYCLE_STEP_DEG / 2;
      expect(Math.abs(runCycle(input).imepGrossPa / whole - 1), name).toBeLessThan(0.005);
    }
  });

  it('compresses isentropically when nothing burns and nothing is lost', () => {
    COEFF.WOSCHNI_K = 0; COEFF.CREVICE_VOLUME_FRAC = 0; COEFF.BLOWBY_PER_BAR_S = 0;
    const products = productsPerKgCharge(1.15, FUEL);
    const gas = freshCharge(1.15, FUEL.stoich, 0.05, gasOf(products));
    const clearance = swept / 9.3;
    const ratio = 3.5; const th = (Math.PI * 3) / 4; // 135 degrees either side of firing TDC
    const vIvc = clearance + (swept / 2) * (ratio + 1 - Math.cos(th) - Math.sqrt(ratio ** 2 - Math.sin(th) ** 2));
    const trappedMassKg = 6.6e-4; const trappedK = 334;
    const trappedPa = (trappedMassKg * gas.r * trappedK) / vIvc;
    const c = runCycle(at({ heatJ: 0, sparkBtdc: -170, evoAtdc: 135, ivcAbdc: 45, products, trappedMassKg, trappedK, trappedPa }));
    // Opened as far after TDC as it closed before it: back to the start, no net work.
    expect(Math.abs(c.imepGrossPa) / c.peakPressurePa).toBeLessThan(1e-3);
    // The isentrope, worked out on its own: cv dT / T = -R dV / V, summed in 0.1 K steps.
    let t = trappedK; let left = gas.r * Math.log(vIvc / clearance);
    while (left > 0) { left -= (cvOf(gas, t) * 0.1) / t; t += 0.1; }
    const peak = (trappedMassKg * gas.r * t) / clearance;
    expect(Math.abs(c.peakPressurePa / peak - 1)).toBeLessThan(0.003);
  });

  it('comes out at the textbook fuel-air cycle with instant burning and no losses', () => {
    // Heywood 1988, figure 5-9: at compression 10, stoichiometric, about 0.44 of the fuel's energy;
    // falling to about 0.37 at an equivalence ratio of 1.2.
    COEFF.WOSCHNI_K = 0; COEFF.CREVICE_VOLUME_FRAC = 0; COEFF.BLOWBY_PER_BAR_S = 0;
    const eff = (phi) => {
      const m = 6.6e-4; const fuelKg = (0.95 * m * phi) / (phi + 14.7);
      const c = runCycle(at({ phi, compression: 10, ivcAbdc: 0, evoAtdc: 180, burnDeg: 4, sparkBtdc: 2, trappedPa: 1e5, trappedMassKg: m }));
      return (c.imepGrossPa * swept) / (fuelKg * FUEL.lhv);
    };
    expect(eff(1)).toBeGreaterThan(0.42); expect(eff(1)).toBeLessThan(0.46);
    expect(eff(1.2)).toBeGreaterThan(0.355); expect(eff(1.2)).toBeLessThan(0.39);
  });

  it('reads the gases at their tabulated heat capacities (JANAF, 2000 K, J/mol K)', () => {
    for (const [k, molarG, cp] of /** @type {[string, number, number][]} */ ([['N2', 28.013, 35.97], ['O2', 31.998, 37.74], ['CO2', 44.01, 60.35], ['H2O', 18.015, 51.18], ['CO', 28.01, 36.25], ['H2', 2.016, 34.28]])) {
      const g = gasOf({ [k]: 1000 / molarG });
      expect(Math.abs((((cvOf(g, 2000) + g.r) * molarG) / 1000) / cp - 1), k).toBeLessThan(0.015);
    }
  });
});
