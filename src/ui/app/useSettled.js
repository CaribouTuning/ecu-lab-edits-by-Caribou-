/** The build once it stops changing: what everything expensive is worked out from. */

import { useEffect, useMemo, useState } from 'react';

/** How long a hardware value must hold still before the engine is rebuilt for it, ms. */
const SETTLE_MS = /** @type {any} */ (import.meta).env?.MODE === 'test' ? 0 : 180;

/**
 * A value once it has stopped changing for SETTLE_MS: the same value, later.
 * @template T
 * @param {T} value
 * @param {string} [jump] what no drag changes; a new one settles at once
 * @returns {T}
 */
function useSettled(value, jump = '') {
  const [settled, setSettled] = useState(value);
  const [lastJump, setLastJump] = useState(jump);
  const jumped = jump !== lastJump;
  if (jumped) { setLastJump(jump); setSettled(value); }
  useEffect(() => {
    if (SETTLE_MS === 0 || settled === value) return undefined;
    const t = window.setTimeout(() => setSettled(value), SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps -- restarts on a new value only; `settled` catching up must not restart it
  return SETTLE_MS === 0 || jumped ? value : settled;
}

/**
 * The BUILD slice with the engine's hardware as it settles: everything a new engine costs (its
 * breathing grid, the full-throttle pull, the advice) follows a slider once it stops for a
 * moment, not at every step of a drag, which held the page for most of a second a step.
 * @param {import('../state/initialState.js').BuildState} liveBuild
 * @returns {import('../state/initialState.js').BuildState}
 */
export function useSettledBuild(liveBuild) {
  const jump = [liveBuild.presetId, liveBuild.engineReady, liveBuild.engineConfig?.configuration, liveBuild.turboOn, liveBuild.turbineIdx,
    liveBuild.turbineCount, liveBuild.compressorIdx, liveBuild.exhaustDiaIdx, liveBuild.blowerId].join('|');
  const settledCfg = useSettled(liveBuild.engineConfig, jump);
  const settledMods = useSettled(liveBuild.mods, jump);
  return useMemo(
    () => (settledCfg === liveBuild.engineConfig && settledMods === liveBuild.mods ? liveBuild : { ...liveBuild, engineConfig: settledCfg, mods: settledMods }),
    [liveBuild, settledCfg, settledMods],
  );
}
