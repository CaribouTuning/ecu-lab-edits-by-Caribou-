/**
 * TUNE: a Mac app's window, a sidebar of the ECU's tables beside the open one.
 *
 * CAREER: the TUNE pages and ECU settings a shop can use grow with its training. A locked
 * page still shows in the sidebar, with a padlock, so the player can see what there is to
 * learn; opening one says which course opens it.
 */

import { Activity, Droplets, Fuel, Lock, Wind, Zap } from 'lucide-react';
import React from 'react';

import { TUNE_VIEWS } from '../../app/tunePages.js';
import { pageUnlocked, sectionUnlocked, trainingFor } from '../../career/shop.js';
import { EcuSection } from '../../components/ecu/EcuSection.jsx';
import { KnockLearnNote } from '../../components/ecu/KnockLearnNote.jsx';
import { MapSlots } from '../../components/ecu/MapSlots.jsx';
import { PageTabs } from '../../components/PageTabs.jsx';
import { TuneStart } from '../../components/TuneStart.jsx';
import { ThrottleLoadContext } from '../../components/TuningGrid.jsx';
import deskApps from '../../desk/Apps.module.css';
import { Button } from '../../primitives/Button.jsx';
import { Panel } from '../../primitives/Panel.jsx';
import { useCareer, useSession, useTune } from '../../state/StoreProvider.jsx';
import { AirflowScreen } from '../tune/AirflowScreen.jsx';
import { EcuControlScreen } from '../tune/EcuControlScreen.jsx';
import { FuelScreen } from '../tune/FuelScreen.jsx';
import { InjectorsScreen } from '../tune/InjectorsScreen.jsx';
import { SensorsScreen } from '../tune/SensorsScreen.jsx';
import { SparkScreen } from '../tune/SparkScreen.jsx';

/** @typedef {import('../../career/shop.js').Career} Career */

/**
 * CAREER: an ECU settings block the shop has not trained for, in place of the block.
 * @param {{section: string}} props
 */
function LockedSettings({ section }) {
  const course = trainingFor(section, 'section');
  return (
    <div style={{ margin: '4px 0 16px', padding: '10px 12px', borderRadius: 10, border: `1px dashed var(--line)`, fontSize: 12, color: 'var(--ink2)', lineHeight: 1.55, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      <Lock size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
      <span>The ECU&apos;s settings for this page are locked until the shop takes the <b style={{ color: 'var(--ink)' }}>{course?.title ?? 'right'}</b> course.</span>
    </div>
  );
}

/**
 * The operating point the table editors mark, while the LIVE engine is running.
 * @param {import('../../state/initialState.js').SessionState} session
 * @param {number} baroKpa
 */
function liveVarsOf({ live, throttleInput }, baroKpa) {
  const liveEcu = live?.ecu;
  const liveRow = liveEcu?.log?.[liveEcu.log.length - 1];
  return live?.running && liveRow ? {
    rpm: live.rpm, map: liveEcu.sMap, ect: liveEcu.sEct, iat: liveEcu.sIat, volts: liveEcu.volts,
    tps: liveEcu.sTps, pedal: throttleInput, maf: live.live?.maf, mafSig: liveRow.mafSig, camIn: liveEcu.camIn,
    ...(liveRow.airLoad != null ? { airLoad: liveRow.airLoad } : {}), bfs: liveRow.bfs,
    boostTarget: liveEcu.boostTargetRamped, baro: baroKpa,
    railDp: liveRow.railDp, injOpenCmd: liveRow.injOpenCmd,
  } : null;
}

/**
 * The sidebar, as a Mac app lists its documents: the tables, VE first, then every other ECU
 * page, and under them the ECU's four map slots. CAREER's locked pages keep their padlock. A
 * count on a page is how many of the last pull's log entries send you there, shown only while
 * that pull still describes this setup.
 * @param {{
 *   tuneView: string, tuneViews: typeof TUNE_VIEWS, attention: Record<string, number>,
 *   inCareer: boolean, career: Career|null, onPick: (id: string) => void,
 * }} props
 */
function TuneSidebar({ tuneView, tuneViews, attention, inCareer, career, onPick }) {
  return (
    <nav className={deskApps.tuneSidebar} aria-label="ECU tables">
      <div className={deskApps.sideHead}>Tables</div>
      {/* On a phone: every page as a small tab, all in sight. */}
      <div className={deskApps.tunePicker}>
        <PageTabs when="(max-width: 560px)" label="Tuning pages" current={tuneView} onPick={onPick}
          pages={tuneViews.map((v) => ({
            id: v.id, name: v.name ?? v.label, short: v.short, icon: v.icon,
            locked: inCareer && !pageUnlocked(career, v.id), flagged: attention[v.id] ?? 0,
          }))} />
      </div>
      {/* data-plain: the page tabs draw their own open state; the map slots below must keep the
          selection style, or the running map looks like the idle ones. */}
      <div className={`${deskApps.tuneTabs} ${deskApps.tuneTabsWide}`} data-plain="">
        {tuneViews.map((v) => {
          const on = tuneView === v.id;
          const locked = inCareer && !pageUnlocked(career, v.id);
          const flagged = attention[v.id] ?? 0;
          const name = v.name ?? v.label;
          const Icon = v.icon;
          return (
            <button key={v.id} type="button" aria-current={on ? 'page' : undefined} className={deskApps.tuneTab}
              onClick={() => onPick(v.id)}
              title={flagged ? `${flagged} ${flagged === 1 ? 'entry' : 'entries'} in the last pull's log point here` : undefined}
              aria-label={locked ? `${name}, locked until the shop trains for it`
                : flagged ? `${name}, named by ${flagged} ${flagged === 1 ? 'entry' : 'entries'} in the last pull's log` : undefined}>
              <span className={deskApps.tuneTile} data-page={locked ? 'locked' : v.id} aria-hidden="true">
                {locked ? <Lock size={12} strokeWidth={2.2} /> : <Icon size={12} strokeWidth={2.2} />}
              </span>
              <span className={deskApps.tuneTabName}>{name}</span>
              {flagged > 0 && <span aria-hidden="true" className={deskApps.tuneFlag}>{flagged}</span>}
            </button>
          );
        })}
      </div>
      <div className={deskApps.sideHead}>Maps</div>
      <div className={deskApps.sideMaps}><MapSlots /></div>
    </nav>
  );
}

/**
 * CAREER: a page the shop has not trained for.
 * @param {{page: string, onJobs: () => void}} props
 */
function LockedPage({ page, onJobs }) {
  const course = trainingFor(page);
  return (
    <div style={{ padding: 16 }}>
      <Panel>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>
          <Lock size={15} aria-hidden="true" /> Your shop has not learned this yet
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--ink2)', lineHeight: 1.6, marginBottom: 12 }}>
          {course ? <>The <b style={{ color: 'var(--ink)' }}>{course.title}</b> course opens this page. It is in the Jobs app, under Training.</> : 'Training opens this page.'}
        </div>
        <Button size="sm" onClick={onJobs}>Open Jobs</Button>
      </Panel>
    </div>
  );
}

const CONTROL_TITLES = { boost: 'Boost control', vvt: 'Variable cam timing', idle: 'Idle control', protect: 'Engine protection', torque: 'Torque management', nitrous: 'Nitrous control' };

/**
 * @param {{
 *   tuneView: string,
 *   tuneViews: typeof TUNE_VIEWS,
 *   attention: Record<string, number>,
 *   inCareer: boolean,
 *   vvel: boolean,
 *   baroKpa: number,
 *   calAdvice: any,
 *   veLog: any,
 *   dutyPreview: any, dutyRpm: number, injectorCc: number,
 *   needsMafRecal: boolean, pullFresh: boolean, chartData: any[],
 *   goSection: (tab: string, section: string) => void,
 *   changeTab: (tab: string) => void,
 *   setSelection: (selection: any) => void,
 * }} props `vvel`: the engine throttles on its valve lift, so its tables can be read by load
 */
export function TuneRoute({
  tuneView, tuneViews, attention, inCareer, vvel, baroKpa, calAdvice, veLog,
  dutyPreview, dutyRpm, injectorCc, needsMafRecal, pullFresh, chartData,
  goSection, changeTab, setSelection,
}) {
  const [career] = useCareer();
  const [tune] = useTune();
  const [session] = useSession();
  const { result } = session;
  const airModel = tune.ecu?.config?.airModel ?? 'blend';
  const liveVars = liveVarsOf(session, baroKpa);
  const lockedPage = inCareer && tuneView != null && !pageUnlocked(career, tuneView) ? tuneView : null;
  const tunePage = !lockedPage;
  /** @param {string} sec */
  const ecuOpen = (sec) => !inCareer || sectionUnlocked(career, sec);
  return (
    <div className={deskApps.tuneLayout}>
      <TuneSidebar tuneView={tuneView} tuneViews={tuneViews} attention={attention} inCareer={inCareer} career={career}
        onPick={(id) => { goSection('tune', id); setSelection(null); }} />
      <div className={deskApps.tuneMain}>
        {/* SANDBOX, an engine just built: how to start (a safe base map, a guide, or the advice). */}
        {!inCareer && <div style={{ padding: '12px 16px 0' }}><TuneStart advice={calAdvice} page={tuneView} onGo={(id) => (id === 'dyno' ? changeTab('dyno') : id.startsWith('build:') ? goSection('build', id.slice(6)) : goSection('tune', id))} /></div>}
        {lockedPage && <LockedPage page={lockedPage} onJobs={() => changeTab('shop')} />}

        <ThrottleLoadContext.Provider value={airModel === 'alphan' || (vvel && tune.ecu?.vvt?.lift ? 'load' : false)}>
        {tunePage && tuneView === 'airflow' && (
          <AirflowScreen veLog={veLog}>
            {ecuOpen('airflow') ? <EcuSection embedded section="airflow" title="Air model" icon={Wind} liveVars={liveVars} /> : <LockedSettings section="airflow" />}
          </AirflowScreen>
        )}

        {tunePage && tuneView === 'spark' && (
          <SparkScreen calAdvice={calAdvice}>
            {ecuOpen('spark') ? <EcuSection embedded section="spark" title="Spark corrections & knock control" icon={Zap} liveVars={liveVars} /> : <LockedSettings section="spark" />}
            {ecuOpen('spark') && <KnockLearnNote />}
          </SparkScreen>
        )}

        {tunePage && tuneView === 'fuel' && (
          <FuelScreen calAdvice={calAdvice}>
            {ecuOpen('fuel') ? <EcuSection embedded section="fuel" title="Fuel strategy & enrichment" icon={Droplets} liveVars={liveVars} /> : <LockedSettings section="fuel" />}
          </FuelScreen>
        )}
        </ThrottleLoadContext.Provider>

        {tunePage && tuneView === 'injectors' && (
          <InjectorsScreen dutyPreview={dutyPreview} dutyRpm={dutyRpm} injectorCc={injectorCc}>
            <EcuSection embedded section="injectors" title="Injector settings" icon={Fuel} liveVars={liveVars} />
          </InjectorsScreen>
        )}

        {tunePage && tuneView === 'sensors' && (
          <SensorsScreen needsMafRecal={needsMafRecal} chartData={chartData} result={result} pullFresh={pullFresh}>
            <EcuSection embedded section="sensors" title="Sensor calibration" icon={Activity} liveVars={liveVars} />
          </SensorsScreen>
        )}

        {tunePage && tuneView in CONTROL_TITLES && (
          <EcuControlScreen section={/** @type {any} */ (tuneView)} title={CONTROL_TITLES[tuneView]} icon={TUNE_VIEWS.find((x) => x.id === tuneView).icon} liveVars={liveVars} />
        )}
      </div>
    </div>
  );
}
