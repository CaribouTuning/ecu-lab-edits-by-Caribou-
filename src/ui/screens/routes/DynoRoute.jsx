/**
 * DYNO: the car on the rollers, its controls and the dyno's computer.
 *
 * Walked up to the dyno in the shop (Station.jsx): the camera is on the car, the dyno's own
 * controls (the load, the nitrous switch, RUN) are its control box, and what the pull measured
 * is on the bench computer beside it, a screen a button.
 */

import { TrendingUp } from 'lucide-react';
import React from 'react';

import { FUEL_CHOICES, SWEEP_START_RPM, cellsNotRunBy, layoutById } from '../../../sim/index.js';
import { sectionAvailable } from '../../commands.js';
import { problemsOf } from '../../components/fixOrder.js';
import { TableSurface } from '../../components/surface/TableSurface.jsx';
import deskApps from '../../desk/Apps.module.css';
import { VeCurve } from '../../desk/BenchScreens.jsx';
import { DynoConsole } from '../../desk/Consoles.jsx';
import { Computer, Station, Surface } from '../../desk/Station.jsx';
import { Panel } from '../../primitives/Panel.jsx';
import { buildName } from '../../state/baseMap.js';
import { ACTIONS } from '../../state/reducer.js';
import { ghostLabel } from '../../state/runLog.js';
import { useSession, useTune } from '../../state/StoreProvider.jsx';
import { T } from '../../theme.js';
import { useUnits } from '../../units.js';
import { DataScreen } from '../dyno/DataScreen.jsx';
import { HistoryScreen } from '../dyno/HistoryScreen.jsx';
import { LogScreen } from '../dyno/LogScreen.jsx';
import { ResultScreen } from '../dyno/ResultScreen.jsx';
import { ScoreScreen } from '../dyno/ScoreScreen.jsx';
import { EngineFailed } from './EngineFailed.jsx';

/** @typedef {import('../../state/initialState.js').BuildState} BuildState */
/** @typedef {import('../../state/initialState.js').TuneState} TuneState */

/**
 * The run sheet, as dyno software shows one before the first pull: what is on the rollers and
 * what the pull will do. The curves, the log and the score replace it once a pull is made.
 * @param {{build: BuildState, engineDerived: any, loadKpa: number, jobOnBay: any}} props
 */
function RunSheet({ build, engineDerived, loadKpa, jobOnBay }) {
  return (
    <div className={deskApps.runSheet}>
      <div className={deskApps.runSheetHead}>Ready to run</div>
      <dl className={deskApps.runSheetList}>
        <dt>Car</dt><dd>{jobOnBay ? `${jobOnBay.customer.name}'s ${jobOnBay.customer.car}` : 'The shop car, strapped down'}</dd>
        <dt>Engine</dt><dd>{buildName(build) ?? 'Your own build'}, {engineDerived.displacementL.toFixed(1)} L {build.engineConfig.configuration}</dd>
        <dt>Pull</dt><dd>{`${SWEEP_START_RPM.toLocaleString('en-US')} to ${engineDerived.redline.toLocaleString('en-US')} rpm, ${loadKpa >= 100 ? 'full throttle' : `${loadKpa}% throttle`}`}</dd>
        <dt>Fuel</dt><dd>{(() => { const f = FUEL_CHOICES[build.octaneIdx] ?? FUEL_CHOICES[0]; return f.flex ? `Flex fuel, E${Math.round(build.ethanolPct ?? 0)}` : /^\d+$/.test(f.label) ? `${f.label} octane` : f.label; })()}</dd>
      </dl>
      <p className={deskApps.runSheetNote}>
        Press Run a pull on the console. The power and torque curves draw as it sweeps; the pull log, the datalog and the score come up here after.
      </p>
    </div>
  );
}

/**
 * This pull against the one before it.
 * @param {{result: any, prev: import('../../state/runLog.js').RunRecord}} props
 */
function PullDelta({ result, prev }) {
  const U = useUnits();
  const dHp = Math.round(U.power(result.peakHp) - U.power(prev.peakHp));
  const dTq = Math.round(U.torque(result.peakTq) - U.torque(prev.peakTq));
  const knockNow = result.events.filter((e) => e.type === 'knock').length;
  const dKnock = knockNow - prev.knocks;
  const fmtDelta = (v, unit) => `${v > 0 ? '+' : ''}${v}${unit}`;
  return (
    <Panel tight style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
      <TrendingUp size={15} color="var(--ink2)" style={{ flexShrink: 0 }} />
      <div style={{ display: 'flex', gap: 14, fontSize: 12.5, flexWrap: 'wrap' }}>
        <span style={{ color: dHp === 0 ? 'var(--ink2)' : dHp > 0 ? T.ok : T.dangerInk, fontFamily: 'var(--sans)', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{fmtDelta(dHp, ` ${U.wheelUnit}`)}</span>
        <span style={{ color: dTq === 0 ? 'var(--ink2)' : dTq > 0 ? T.ok : T.dangerInk, fontFamily: 'var(--sans)', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{fmtDelta(dTq, ` ${U.torqueUnit}`)}</span>
        <span style={{ color: dKnock === 0 ? 'var(--ink2)' : dKnock < 0 ? T.ok : T.dangerInk, fontFamily: 'var(--sans)', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{knockNow} knock{knockNow === 1 ? '' : 's'} {dKnock !== 0 ? `(${fmtDelta(dKnock, '')})` : ''}</span>
      </div>
    </Panel>
  );
}

/**
 * Every table the pull read, drawn as a surface, under the datalog.
 * @param {{points: any[], tune: TuneState}} props
 */
function PulledTables({ points, tune }) {
  const { ve, timing, afr } = tune;
  const axes = layoutById(tune.layout);
  return (
    <div className={deskApps.dataTables}>
      <VeCurve points={points} />
      {[
        { title: 'Volumetric efficiency', tbl: ve, ax: axes.ve, lo: 10, hi: 130, unit: '%', decimals: 0 },
        { title: 'Ignition timing', tbl: timing, ax: axes.timing, lo: -5, hi: 45, unit: '°', decimals: 0 },
        { title: 'Air-fuel ratio', tbl: afr, ax: axes.afr, lo: 9, hi: 18, unit: ':1', decimals: 1 },
      ].map((t) => (
        <div key={t.title}>
          <h3 className={deskApps.dataTablesHead}>{t.title}</h3>
          <TableSurface x={t.ax.rpm} y={[...t.ax.load].reverse()} z={[...t.tbl].reverse()} lo={t.lo} hi={t.hi} xLabel="RPM" yLabel={t.ax.loadUnit} unit={t.unit} decimals={t.decimals}
            title={t.title} xVar="rpm" yVar={t.ax.loadUnit === 'kPa' ? 'map' : null} />
        </div>
      ))}
    </div>
  );
}

/**
 * @param {{
 *   build: BuildState,
 *   dynoView: string|null,
 *   sectionFlags: import('../../commands.js').SectionFlags,
 *   jobOnBay: any,
 *   engineDerived: any,
 *   blower: any,
 *   blown: import('../../../sim/damage.js').Part|null,
 *   repairEngine: () => void,
 *   nitrousArmed: boolean,
 *   doRun: () => void,
 *   view: ReturnType<typeof import('../../app/usePullView.js').usePullView>,
 *   calAdvice: any,
 *   goSection: (tab: string, section: string) => void,
 *   selectLogRpm: (rpm: number|null) => void,
 * }} props `jobOnBay` is null outside CAREER
 */
export function DynoRoute({
  build, dynoView, sectionFlags, jobOnBay, engineDerived, blower, blown, repairEngine, nitrousArmed, doRun,
  view, calAdvice, goSection, selectLogRpm,
}) {
  const [session, dispatch] = useSession();
  const [tune] = useTune();
  const U = useUnits();
  const { loadKpa, liveAux, dynoPhase, result, runs, pinnedRunId, running, env } = session;
  const { chartData, bands, wholePullCount, ghost, currentRpm, scores, scoresStale } = view;
  const { nitrous, turboOn } = build;
  // The spark table's own breakpoints.
  const timingAxes = layoutById(tune.layout ?? null).timing;
  // DYNO's gating is irregular ON PURPOSE.
  const shown = running ? 'result' : dynoView;
  /** @type {{id: string, label: string, flag?: boolean}[]} */
  const keys = [];
  if (result) keys.push({ id: 'result', label: 'Curves' });
  if (!running) {
    for (const [id, label] of [['log', 'Pull log'], ['data', 'Data'], ['score', 'Score'], ['history', 'History']]) {
      if (!(id === 'history' ? (result || runs.length > 0) : result)) continue;
      if (!sectionAvailable(`dyno/${id}`, sectionFlags)) continue;
      keys.push({ id, label, flag: id === 'log' && problemsOf(result.events).length > 0 });
    }
  }
  const pick = (id) => goSection('dyno', id);
  return (
    <Station kind="dyno">
      <Surface name="dynoConsole" kind="console" label="Dyno controls">
        <DynoConsole
          loadKpa={loadKpa} onLoad={(v) => dispatch({ type: ACTIONS.SET_SESSION_FIELD, field: 'loadKpa', value: v })}
          nitrous={nitrous} nitrousArmed={nitrousArmed} onNitrous={(v) => dispatch({ type: ACTIONS.SET_SESSION_FIELD, field: 'liveAux', value: { ...liveAux, nitrous: v } })}
          running={running} phase={dynoPhase} rpm={running || result ? currentRpm : 0} onRun={doRun} failed={!!blown}
        />
      </Surface>
      <Surface name="dynoMonitor" kind="monitor" label="Dyno computer">
      <Computer
        label="Dyno computer" screens={keys} current={shown} onScreen={pick}
        title="Caribou Dyno" look="dyno" live={running}
        status={running ? `${Math.round(currentRpm)} rpm` : result ? `Peak ${U.fmtWheel(result.peakHp)}, ${U.fmtTorque(result.peakTq)}` : null}
      >
        {blown && !running && <EngineFailed part={blown} onRepair={repairEngine} />}
        {!result && !(runs.length > 0 && dynoView === 'history') && (
          <RunSheet build={build} engineDerived={engineDerived} loadKpa={loadKpa} jobOnBay={jobOnBay} />
        )}

        {result && runs[1] && !running && shown === 'result' && <PullDelta result={result} prev={runs[1]} />}

        {result && shown === 'result' && (
          <ResultScreen
            chartData={chartData}
            engineDerived={engineDerived}
            ghostLabel={ghostLabel(ghost, pinnedRunId)}
            // `bands` is memoised on `result`, which is banked at sweep START: hidden
            // while `running`, or the next pull's knock/lean tint would leak onto a
            // chart that has not drawn a trace yet, and a band clicked mid-reveal
            // would navigate to a log gated on `!running`.
            bands={running ? [] : bands}
            wholePullCount={running ? 0 : wholePullCount}
            onSelectRpm={selectLogRpm}
            running={running}
            air={/** @type {any} */ (runs[0]?.inputs)?.conditions?.env ?? env}
            boosted={turboOn || !!blower}
          />
        )}

        {result && !running && shown === 'data' && (
          <>
            <DataScreen />
            <PulledTables points={result.points} tune={tune} />
          </>
        )}

        {result && !running && shown === 'log' && (
          <LogScreen flagged={result ? cellsNotRunBy(calAdvice.overAdvanced, result, timingAxes) : []} axes={timingAxes} />
        )}

        {result && !running && shown === 'score' && scores && (
          <ScoreScreen scores={scores} stale={scoresStale} />
        )}

        {!running && shown === 'history' && (
          <HistoryScreen />
        )}
      </Computer>
      </Surface>
    </Station>
  );
}
