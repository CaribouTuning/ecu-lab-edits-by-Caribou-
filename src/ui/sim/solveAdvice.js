/** The pull and the advice every screen reads, worked out off the drawing thread. */

import { calibrationAdvice, intakeCamAt, portStagingOf, simulateSweep } from '../../sim/index.js';
import { pullInputs } from '../state/pullInputs.js';

/**
 * The full-throttle pull and the advice on the tables, as EcuLab.jsx works them out.
 * @param {any} st the store's state
 * @param {{piston: number, bearing: number, valve: number}} [health] the engine's condition, whole percent
 * @returns {{pull: any, advice: any}}
 */
export function solveAdvice(st, health) {
  const { args, veTruth, mafErrorBase } = pullInputs({ ...st, session: { ...st.session, loadKpa: 100 } });
  const pull = simulateSweep({ ...args, ...(health ? { health } : {}) });
  const advice = calibrationAdvice({
    ve: st.tune.ve, veTruth, timing: st.tune.timing, afr: st.tune.afr, layout: st.tune.layout, derived: args.derived,
    octaneBonus: args.octaneBonus, fuel: args.fuel, mods: args.mods, turboOn: args.turboOn, boostCurve: args.boostCurve,
    compressor: args.compressor, turbine: args.turbine, camAt: intakeCamAt(st.build.engineConfig, st.tune.ecu?.vvt),
    exhaustDia: args.exhaustDia, injectorCc: args.injectorCc, ecuInjectorCc: args.ecuInjectorCc, mafScalar: args.mafScalar,
    mafErrorBase, pull, health, portKit: portStagingOf({ injector: st.tune.ecu.injector }, args.ecu.hw.portKit),
  });
  return { pull, advice };
}
