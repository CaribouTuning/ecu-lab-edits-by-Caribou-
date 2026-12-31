/**
 * Internal energy of the gas in the cylinder against temperature, from what it is made of.
 *
 * cp/R of each species is the NASA seven-coefficient polynomial of GRI-Mech 3.0 (thermo30.dat,
 * http://combustion.berkeley.edu/gri-mech/version30/files30/thermo30.dat), 300-3500 K in two
 * ranges that meet at 1000 K. Fuel vapour is Heywood 1988, table 4.10, gasoline C8.26H15.5.
 * Everything is ideal gas, so u depends on temperature alone. Energies are sensible, from
 * 298.15 K: the heat the flame releases is counted apart (cycle.js).
 */

import { COEFF } from './coefficients.js';

const R = 8.314462;
const REF_K = 298.15;
const MID_K = 1000;

/** cp/R = a1 + a2 T + a3 T^2 + a4 T^3 + a5 T^4, below and above 1000 K. @type {Record<string, [number[], number[]]>} */
const NASA = {
  N2: [[3.298677, 1.4082404e-3, -3.963222e-6, 5.641515e-9, -2.444854e-12],
    [2.92664, 1.4879768e-3, -5.68476e-7, 1.0097038e-10, -6.753351e-15]],
  O2: [[3.78245636, -2.99673416e-3, 9.84730201e-6, -9.68129509e-9, 3.24372837e-12],
    [3.28253784, 1.48308754e-3, -7.57966669e-7, 2.09470555e-10, -2.16717794e-14]],
  CO2: [[2.35677352, 8.98459677e-3, -7.12356269e-6, 2.45919022e-9, -1.43699548e-13],
    [3.85746029, 4.41437026e-3, -2.21481404e-6, 5.23490188e-10, -4.72084164e-14]],
  H2O: [[4.19864056, -2.0364341e-3, 6.52040211e-6, -5.48797062e-9, 1.77197817e-12],
    [3.03399249, 2.17691804e-3, -1.64072518e-7, -9.7041987e-11, 1.68200992e-14]],
  CO: [[3.57953347, -6.1035368e-4, 1.01681433e-6, 9.07005884e-10, -9.04424499e-13],
    [2.71518561, 2.06252743e-3, -9.98825771e-7, 2.30053008e-10, -2.03647716e-14]],
  H2: [[2.34433112, 7.98052075e-3, -1.9478151e-5, 2.01572094e-8, -7.37611761e-12],
    [3.3372792, -4.94024731e-5, 4.99456778e-7, -1.79566394e-10, 2.00255376e-14]],
};

/** Gasoline vapour, cp in cal/(mol K) = A + B t + C t^2 + D t^3 + E / t^2, t = T / 1000; 114.8 g/mol. */
const FUEL = { A: -24.078, B: 256.63, C: -201.68, D: 64.750, E: 0.5808, molarG: 114.8 };
/** Past this the polynomial leaves the range it was fitted over: held flat. */
const FUEL_MAX_K = 1500;

/**
 * One gas, as polynomials ready to evaluate: u(T) in J/kg from 298.15 K.
 * @typedef {object} Gas
 * @property {number} r gas constant, J/(kg K)
 * @property {number[]} lo u's coefficients (T^0..T^5) below 1000 K @property {number[]} hi above it
 */

/** @param {Record<string, number>} molPerKg moles of each species per kg of the gas @returns {Gas} */
export function gasOf(molPerKg) {
  const lo = [0, 0, 0, 0, 0, 0]; const hi = [0, 0, 0, 0, 0, 0];
  let mol = 0;
  for (const k in NASA) {
    const n = molPerKg[k];
    if (!(n > 0)) continue;
    mol += n;
    for (const [out, a] of /** @type {[number[], number[]][]} */ ([[lo, NASA[k][0]], [hi, NASA[k][1]]])) {
      // u = integral of (cp - R) dT.
      out[1] += n * R * (a[0] - 1);
      for (let i = 1; i < 5; i += 1) out[i + 1] += (n * R * a[i]) / (i + 1);
    }
  }
  return settle({ r: mol * R, lo, hi });
}

/** Sets the constants so that u is zero at the reference and the two ranges meet. @param {Gas} g */
function settle(g) {
  g.lo[0] = 0; g.lo[0] = -poly(g.lo, REF_K);
  g.hi[0] = 0; g.hi[0] = poly(g.lo, MID_K) - poly(g.hi, MID_K);
  return g;
}
const poly = (/** @type {number[]} */ c, /** @type {number} */ T) => c[0] + T * (c[1] + T * (c[2] + T * (c[3] + T * (c[4] + T * c[5]))));

/** Internal energy, J/kg, from 298.15 K. @param {Gas} g @param {number} T */
export const energyOf = (g, T) => poly(T < MID_K ? g.lo : g.hi, T);

/** cv, J/(kg K). @param {Gas} g @param {number} T */
export function cvOf(g, T) {
  const c = T < MID_K ? g.lo : g.hi;
  return c[1] + T * (2 * c[2] + T * (3 * c[3] + T * (4 * c[4] + T * 5 * c[5])));
}

/** The fuel vapour as a gas: its energy fitted once to the same polynomial form. */
const FUEL_GAS = (() => {
  const cal = 4.184 / (FUEL.molarG / 1000);
  const cp = (/** @type {number} */ T) => {
    const t = Math.min(T, FUEL_MAX_K) / 1000;
    return cal * (FUEL.A + FUEL.B * t + FUEL.C * t * t + FUEL.D * t ** 3 + FUEL.E / (t * t));
  };
  const r = R / (FUEL.molarG / 1000);
  // cp through five points of each range (a quartic), so the vapour mixes with the other gases.
  const fit = (/** @type {number[]} */ Ts) => {
    const m = Ts.map((T) => [1, T / 1000, (T / 1000) ** 2, (T / 1000) ** 3, (T / 1000) ** 4, cp(T) - r]);
    for (let i = 0; i < 5; i += 1) {
      for (let j = i + 1; j < 5; j += 1) { const f = m[j][i] / m[i][i]; for (let k = i; k < 6; k += 1) m[j][k] -= f * m[i][k]; }
    }
    const a = [0, 0, 0, 0, 0];
    for (let i = 4; i >= 0; i -= 1) { let s = m[i][5]; for (let k = i + 1; k < 5; k += 1) s -= m[i][k] * a[k]; a[i] = s / m[i][i]; }
    return [0, ...a.map((v, i) => v / ((i + 1) * 1000 ** i))];
  };
  return settle({ r, lo: fit([300, 450, 600, 800, 1000]), hi: fit([1000, 1100, 1200, 1350, 1500]) });
})();

/** Air as the model burns it. */
const AIR_GAS = gasOf((() => {
  const o2 = 1000 / (31.998 + COEFF.AIR_N2_PER_O2 * 28.0134);
  return { O2: o2, N2: o2 * COEFF.AIR_N2_PER_O2 };
})());

/**
 * Several gases together, by mass.
 * @param {[number, Gas][]} parts shares of the mass, adding up to 1
 * @returns {Gas}
 */
export function mixGas(parts) {
  const out = { r: 0, lo: [0, 0, 0, 0, 0, 0], hi: [0, 0, 0, 0, 0, 0] };
  for (const [w, g] of parts) {
    out.r += w * g.r;
    for (let i = 0; i < 6; i += 1) { out.lo[i] += w * g.lo[i]; out.hi[i] += w * g.hi[i]; }
  }
  return out;
}

/**
 * The charge before it burns: air and fuel vapour at a mixture, with the burned gas left in it.
 * @param {number} phi equivalence ratio @param {number} stoich @param {number} residualFrac @param {Gas} burned
 */
export function freshCharge(phi, stoich, residualFrac, burned) {
  const fuel = 1 / (1 + stoich / Math.max(1e-3, phi));
  const fresh = 1 - residualFrac;
  return mixGas([[fresh * (1 - fuel), AIR_GAS], [fresh * fuel, FUEL_GAS], [residualFrac, burned]]);
}
