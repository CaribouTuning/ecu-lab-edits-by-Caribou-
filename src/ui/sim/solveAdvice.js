/** The pull and the advice every screen reads first, worked out for the breathing they solve. */

import { calibrationAdvice, intakeCamAt, simulateSweep } from '../../sim/index.js';
import { pullInputs } from '../state/pullInputs.js';

/** @param {any} st the store's state */
export function solveAdvice(st) {
  const { args, veTruth, mafErrorBase } = pullInputs({ ...st, session: { ...st.session, loadKpa: 100 } });
  const pull = simulateSweep(args);
  calibrationAdvice({
    ve: st.tune.ve, veTruth, timing: st.tune.timing, afr: st.tune.afr, layout: st.tune.layout, derived: args.derived,
    octaneBonus: args.octaneBonus, fuel: args.fuel, mods: args.mods, turboOn: args.turboOn, boostCurve: args.boostCurve,
    compressor: args.compressor, turbine: args.turbine, camAt: intakeCamAt(st.build.engineConfig, st.tune.ecu?.vvt),
    exhaustDia: args.exhaustDia, injectorCc: args.injectorCc, ecuInjectorCc: args.ecuInjectorCc, mafScalar: args.mafScalar,
    mafErrorBase, pull,
  });
}
