/**
 * Cylinder deactivation: what a shut cylinder costs.
 *
 * The four idle cylinders of a V8 running on four are not free, and they are not dead weight
 * either. Their valves stay closed, so the gas caught inside is squeezed and let go twice per
 * four-stroke cycle, like a spring. A perfect spring gives back all it takes. This one gives some
 * up on the way: the gas is hotter than the walls near top dead centre and loses heat to them,
 * and a little of it blows past the rings while the pressure is up and seeps back in when the
 * cylinder falls below the crankcase. `gasSpringMepPa` integrates that loop until it repeats.
 *
 * WHERE THE SAVING COMES FROM. The firing cylinders do the whole job, so each one works harder.
 * Half as many draw through the throttle, so manifold pressure rises and the pumping loss falls. The shut ones pump
 * nothing. Their rings and bearings still rub, and that is not reduced. Nothing here multiplies
 * fuel: the point is solved as the smaller engine that fires (`firingEngine`), carrying the
 * whole engine's friction and the shut cylinders' gas springs.
 *
 * WHAT IS TRAPPED. Audi draws one last fresh charge in, unburned, before it shuts the valves
 * ("This intake of fresh air lowers pressure in the cylinders and reduces the energy needed to move
 * the pistons", audi-technology-portal.de, 4.0 TFSI engine with cylinder on demand). So the first
 * charge is the manifold's, and leakage carries it to its settled pressure from there.
 */
import { BARO_KPA, R_AIR } from './constants.js';
import { COEFF } from './coefficients.js';
import { cylinderVolumeM3 } from './cycle.js';
import { rubbingFmepPa } from './friction.js';

/** Integration step, crank degrees. */
const STEP_DEG = 4;
/** Revolutions integrated before the loop is taken as repeating. */
const SETTLE_REVS = 8;

/**
 * The loss of one shut cylinder's gas spring as a mean effective pressure over the four-stroke
 * cycle (two trips up and down per cycle), and the pressures it swings between.
 *
 * @param {object} at
 * @param {number} at.rpm
 * @param {number} at.boreM
 * @param {number} at.strokeM
 * @param {number} at.compression
 * @param {number} at.rodRatio
 * @param {number} [at.wallK] cylinder wall temperature
 * @returns {{mepPa: number, bottomPa: number, peakPa: number}}
 */
export function gasSpringMepPa({ rpm, boreM, strokeM, compression, rodRatio, wallK = COEFF.WALL_TEMP_K }) {
  const area = (Math.PI / 4) * boreM * boreM;
  const swept = area * strokeM;
  const clearance = swept / (compression - 1);
  const cv = R_AIR / (COEFF.GAMMA_UNBURNED - 1);
  const crankcasePa = BARO_KPA * 1000;
  const ups = 2 * strokeM * (rpm / 60);
  const dt = STEP_DEG / (6 * Math.max(rpm, 1));
  // Settled bottom pressure: leakage out near the top balances leakage in near the bottom, so the
  // mean over a turn sits at the crankcase's. Starting there saves the many seconds it takes.
  let meanRatio = 0;
  for (let th = -180; th < 180; th += STEP_DEG) {
    meanRatio += ((clearance + swept) / cylinderVolumeM3(th, clearance, swept, rodRatio)) ** COEFF.GAMMA_UNBURNED;
  }
  meanRatio /= 360 / STEP_DEG;
  let pPa = crankcasePa / meanRatio;
  const bottomPa = pPa;
  const massKg = (pPa * (clearance + swept)) / (R_AIR * wallK);
  let t = wallK;
  let v = clearance + swept;
  let loop = 0;
  let peakPa = 0;
  for (let rev = 0; rev < SETTLE_REVS; rev += 1) {
    loop = 0;
    for (let th = -180; th < 180; th += STEP_DEG) {
      const vNext = cylinderVolumeM3(th + STEP_DEG, clearance, swept, rodRatio);
      const h = COEFF.WOSCHNI_K * boreM ** -0.2 * (pPa / 1000) ** 0.8 * t ** -0.55
        * Math.max(COEFF.WOSCHNI_C1 * ups, 0.1) ** 0.8;
      const wall = 2 * area + (4 * (v - clearance)) / boreM;
      const lost = h * wall * (t - wallK) * dt;
      // Adiabatic over the step, then the heat taken out at constant volume.
      const adiabatic = t * (v / vNext) ** (COEFF.GAMMA_UNBURNED - 1);
      loop += massKg * cv * (t - adiabatic);
      t = adiabatic - lost / (massKg * cv);
      v = vNext;
      pPa = (massKg * R_AIR * t) / v;
      if (pPa > peakPa) peakPa = pPa;
    }
  }
  // `loop` is work done BY the gas over one turn: negative, twice a cycle.
  return { mepPa: (-2 * loop) / swept, bottomPa, peakPa };
}

/** Cylinders an engine can shut off, or 0. @param {any} cfg @returns {number} */
export const deacCylinders = (cfg) => cfg?.deac?.cylinders?.length ?? 0;

/**
 * The engine that is left with some cylinders shut: their share of the displacement and count,
 * with the whole engine kept beside it for the friction it still turns. The same object when
 * none are shut.
 * @param {any} derived from `deriveEngine` @param {number} [shut] cylinders with their valves closed
 */
export function firingEngine(derived, shut = 0) {
  if (!(shut > 0)) return derived;
  const firing = derived.cyl - shut;
  return { ...derived, cyl: firing, displacementL: derived.displacementL * firing / derived.cyl, whole: derived };
}

/**
 * Friction of an engine running on some of its cylinders, as a mean effective pressure on the ones
 * that fire: every cylinder's rubbing, the shut ones' rings loaded by the gas they hold, and what
 * their gas springs lose.
 * @param {number} rpm @param {any} firing from `firingEngine` @param {number} loadKpa
 */
export function deacFrictionPa(rpm, firing, loadKpa) {
  const { whole } = firing;
  const share = firing.cyl / whole.cyl;
  const area = (Math.PI / 4) * (whole.bore / 1000) ** 2;
  const spring = gasSpringMepPa({
    rpm, boreM: whole.bore / 1000, strokeM: whole.displacementL / 1000 / whole.cyl / area,
    compression: whole.compression, rodRatio: whole.rodRatio ?? COEFF.ROD_RATIO, wallK: whole.chamberWallK,
  });
  const rub = (kpa) => rubbingFmepPa(rpm, whole.springPa || 0, whole, kpa);
  return (share * rub(loadKpa) + (1 - share) * (rub(spring.bottomPa / 1000) + spring.mepPa)) / share;
}

/** The exhaust with the shut cylinders marked, for the note: same crank, same pipes, nothing out of
 * those ports. @template {{events: any[]}} G @param {G} geometry @param {any} cfg
 * @param {number} shut how many are shut, in firing order @returns {G} */
export function withShutCylinders(geometry, cfg, shut) {
  if (!(shut > 0) || !cfg?.deac) return geometry;
  const { cylinders, firingOrder } = cfg.deac;
  const quiet = firingOrder.filter((c) => cylinders.includes(c)).slice(0, shut);
  return { ...geometry, events: geometry.events.map((e, i) => (quiet.includes(firingOrder[i]) ? { ...e, shut: true } : e)) };
}
