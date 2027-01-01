/**
 * BUILD: the build bench, the engine on it built a part at a time.
 *
 * The engine is on its build stand in front of the player, the bench computer beside it: one
 * part of the engine at a time, the engine on the stand changing as they choose.
 */

import React from 'react';

import { applyPreset } from '../../../sim/index.js';
import { BuildLocked } from '../../components/BuildSection.jsx';
import deskApps from '../../desk/Apps.module.css';
import { BuildBench } from '../../desk/BuildBench.jsx';
import { offersBaseMap, originPreset } from '../../state/baseMap.js';
import { ACTIONS } from '../../state/reducer.js';
import { safeBaseMap } from '../../state/safeBaseMap.js';
import { useSession, useTune } from '../../state/StoreProvider.jsx';
import { offersTuneStart } from '../../state/tuneStart.js';
import { BoltonsScreen } from '../build/BoltonsScreen.jsx';
import { EngineScreen } from '../build/EngineScreen.jsx';
import { FuelSystemScreen } from '../build/FuelSystemScreen.jsx';
import { InductionScreen } from '../build/InductionScreen.jsx';

/**
 * @param {{
 *   build: import('../../state/initialState.js').BuildState,
 *   buildSection: string|null,
 *   inCareer: boolean,
 *   buildOpen: boolean,
 *   engineDerived: any,
 *   activePreset: any,
 *   veAdvice: any,
 *   goSection: (tab: string, section: string) => void,
 *   onRun: () => void,
 *   toggleBuildSection: (section: string|null) => void,
 *   resetToStock: () => void,
 * }} props `build` is the build as it settles (app/useSettled.js), not every step of a drag;
 *   `buildOpen` is a CAREER job whose customer pays for parts; `onRun` goes to the engine stand
 */
export function BuildRoute({
  build, buildSection, inCareer, buildOpen, engineDerived, activePreset, veAdvice,
  goSection, onRun, toggleBuildSection, resetToStock,
}) {
  const [tune, dispatch] = useTune();
  const [session] = useSession();
  return (
    <div className={deskApps.buildPage} data-fill="" role="region" aria-label="Build">
    <BuildLocked.Provider value={inCareer && !buildOpen}>
      <BuildBench
        full
        part={buildSection ?? 'engine'} onPart={(id) => goSection('build', id)}
        preset={originPreset(build)} derived={engineDerived} rpm={session.live.running ? session.live.rpm : 0}
        onBaseMap={offersBaseMap(build) && !inCareer ? () => dispatch(/** @type {any} */ (safeBaseMap({ build, tune, session }).action)) : null}
        // Back to the factory engine as built: asked first when the tables hold work.
        onRun={onRun}
        onTune={offersTuneStart({ mode: session.mode, build }) ? () => goSection('tune', 'airflow') : null}
        locked={inCareer && !buildOpen}
        onStock={(p) => dispatch(tune.tablesDirty ? { type: ACTIONS.SET_PRESET_PROMPT, value: p } : { type: ACTIONS.APPLY_PRESET, preset: applyPreset(p) })}
        notice={inCareer ? (buildOpen
          ? <><b>Build it.</b> This is an engine-building job: every part is yours to choose, and the customer pays for them. Build to the list on their ticket, then run it and tune it.</>
          : <><b>The customer&apos;s car.</b> Look through what is fitted. The parts are theirs: the job is the calibration, so nothing here can be changed.</>) : null}
      >
        {(buildSection ?? 'engine') === 'engine' || buildSection === 'block' || buildSection === 'head' || buildSection === 'ignition' ? (
          <EngineScreen
            active onToggle={toggleBuildSection} part={/** @type {any} */ (buildSection ?? 'engine')}
            engineDerived={engineDerived} activePreset={activePreset} veAdvice={veAdvice}
            onResetToStock={resetToStock}
          />
        ) : null}
        {buildSection === 'induction' && <InductionScreen active onToggle={toggleBuildSection} />}
        {buildSection === 'fuel' && <FuelSystemScreen active onToggle={toggleBuildSection} />}
        {buildSection === 'boltons' && <BoltonsScreen active onToggle={toggleBuildSection} />}
      </BuildBench>
    </BuildLocked.Provider>
    </div>
  );
}
