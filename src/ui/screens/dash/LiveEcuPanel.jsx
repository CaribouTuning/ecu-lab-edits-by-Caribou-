/**
 * LIVE's engine management panel: what the ECU is doing, the loads a driver switches
 * on, the day's air, faults to inject, a data logger, and the correction stack behind
 * the numbers.
 *
 * Renders at 20 Hz with the rest of LIVE (see LiveScreen.jsx), so it only reads.
 */

import { Cpu } from 'lucide-react';
import React from 'react';

import { FAULTABLE_SENSORS, ecuHardwareOf } from '../../../sim/index.js';
import { CorrectionStack } from '../../components/ecu/CorrectionStack.jsx';
import { FaultCodes } from '../../components/ecu/FaultCodes.jsx';
import { MapSlots } from '../../components/ecu/MapSlots.jsx';
import { ExpandableInfo } from '../../components/ExpandableInfo.jsx';
import { Eyebrow } from '../../primitives/Eyebrow.jsx';
import { Panel } from '../../primitives/Panel.jsx';
import { StatTile } from '../../primitives/StatTile.jsx';
import { Toggle } from '../../primitives/Toggle.jsx';
import { ACTIONS } from '../../state/reducer.js';
import { useBuild, useSession, useTune } from '../../state/StoreProvider.jsx';

import { LiveDatalog } from './LiveDatalog.jsx';
import styles from './LiveEcuPanel.module.css';
import { useUnits } from '../../units.js';

/** @returns {React.ReactElement|null} */
export function LiveEcuPanel() {
  const [session, dispatch] = useSession();
  const [build] = useBuild();
  const [tune] = useTune();
  const U = useUnits();
  const kit = build.nitrous;
  const blowerFitted = !build.turboOn && !!build.blowerId;
  const ecuHw = ecuHardwareOf(build);
  const vvelFitted = !!ecuHw.vvel;
  const deacFitted = !!ecuHw.deac;
  const learns = !!ecuHw.gmKnockLearn && !!tune.ecu?.ignition?.knockLearnEnabled;
  const live = /** @type {Record<string, any>} */ (session.live);
  const e = live.ecu;
  const setSession = (field, value) => dispatch({ type: ACTIONS.SET_SESSION_FIELD, field, value });
  const aux = session.liveAux ?? { ac: false, lights: false };
  const faults = session.faults ?? {};
  const env = session.env ?? { ambientC: 25, altitudeM: 0 };

  const row = e?.log?.[e.log.length - 1];

  return (
    <Panel style={{ background: 'var(--panel)', marginBottom: 10 }}>
      <Eyebrow icon={Cpu}>Engine management</Eyebrow>

      {row && live.running ? (
        <div className={styles.tiles}>
          <StatTile label="Knock retard" value={row.knockRetard.toFixed(1)} unit="°" tone={row.knockRetard > 0 ? 'warn' : 'neutral'} />
          {learns && <StatTile label="Knock learn" value={(row.knockLearn ?? 0).toFixed(0)} unit="%" tone={row.learnDeg > 0 ? 'warn' : 'neutral'} />}
          <StatTile label="Accel enrich" value={(Math.round(row.ae) || 0).toFixed(0)} unit="%" />
          <StatTile label="Cyl gets" value={row.filmFactor} unit="% of fuel" />
          <StatTile label="Battery" value={row.volts.toFixed(1)} unit="V" />
          <StatTile label="Oil" value={row.oil} unit="kPa" tone={e.protect.includes('oil pressure') ? 'danger' : 'neutral'} />
          <StatTile label="Protections" value={e.protect.length ? e.protect.join(', ') : 'none'} tone={e.protect.length ? 'warn' : 'ok'} />
          {blowerFitted && <StatTile label="Blower" value={Math.round(row.blowerRpm).toLocaleString('en-US')} unit="rpm" />}
          {kit && <StatTile label="Nitrous" value={U.massFlow(row.nitrous).toFixed(2)} unit={U.massFlowUnit} tone={row.nitrous > 0 ? 'warn' : 'neutral'} />}
          {kit && (row.bottle > 0
            ? <StatTile label="Bottle" value={U.metric ? U.boost(row.bottle).toFixed(0) : String(row.bottle)} unit={U.boostUnit} tone={row.bottle < 850 ? 'warn' : 'neutral'} />
            : <StatTile label="Bottle" value="empty" tone="danger" />)}
        </div>
      ) : (
        <p className={styles.muted}>Start the engine to see the ECU's controllers at work.</p>
      )}
      {e?.limp && <div className={styles.limp}>LIMP MODE — {e.limp}. Reduced power until it clears.</div>}
      <FaultCodes dtc={e?.dtc} onClear={() => setSession('liveAux', { ...aux, dtcClears: (aux.dtcClears ?? 0) + 1 })} />

      <div className={styles.slots}>
        <MapSlots compact />
        <span className={styles.hint}>Switch maps on the fly — the engine runs the new calibration on its next step.</span>
      </div>

      <div className={styles.loads}>
        <Toggle label="A/C compressor" sub="About 11 Nm on the crank when the clutch is in — watch the idle hold it" checked={!!aux.ac} onChange={(v) => setSession('liveAux', { ...aux, ac: v })} />
        <Toggle label="Headlights & fans" sub="45 A more from the alternator, which it takes from the crank" checked={!!aux.lights} onChange={(v) => setSession('liveAux', { ...aux, lights: v })} />
        <Toggle label="Clutch in — launch armed" sub="With launch control on (TUNE › TORQUE), full throttle holds the engine on the two-step" checked={!!aux.launch} onChange={(v) => setSession('liveAux', { ...aux, launch: v })} />
        {kit && (
          <Toggle label="Nitrous armed" sub={`${kit.shotHp} shot ${kit.kit} kit — sprays at full throttle inside the window set on TUNE › NITROUS${row ? (row.bottle > 0 ? `; bottle at ${row.bottle} psi` : '; the bottle is empty') : ''}`}
            checked={aux.nitrous !== false} onChange={(v) => setSession('liveAux', { ...aux, nitrous: v })} />
        )}
        {kit && (
          <button type="button" className={styles.chip} style={{ alignSelf: 'flex-start' }}
            onClick={() => setSession('liveAux', { ...aux, bottleFills: (aux.bottleFills ?? 0) + 1 })}>
            Fit a full {kit.bottleLb ?? 10} lb bottle
          </button>
        )}
      </div>

      <div className={styles.sectionHead}><span>Data log</span></div>
      <LiveDatalog />

      {e?.breakdown && live.running && live.live && (
        <>
          <div className={styles.sectionHead}><span>Where the numbers come from</span></div>
          <p className={styles.muted}>Each value starts from your table, then lists every adjustment the ECU made, in order. If a number surprises you, the line that moved it is here.</p>
          <CorrectionStack breakdown={{ ...e.breakdown, boost: e.boostSteps }} result={{ timing: live.live.timing, lambda: live.live.lambda }} />
        </>
      )}

      <details className={styles.details}>
        <summary className={styles.summary}>Conditions &amp; fault injection</summary>
        <div className={styles.detailsBody}>
          <label className={styles.slider}>
            <span>Ambient {Math.round(env.ambientC)} °C</span>
            <input type="range" min={-20} max={45} step={1} value={Math.round(env.ambientC)} aria-label="Ambient temperature"
              onChange={(ev) => setSession('env', { ...env, ambientC: Number(ev.target.value) === 25 ? 24.85 : Number(ev.target.value) })} />
          </label>
          <label className={styles.slider}>
            <span>Altitude {env.altitudeM} m</span>
            <input type="range" min={0} max={3000} step={100} value={env.altitudeM} aria-label="Altitude"
              onChange={(ev) => setSession('env', { ...env, altitudeM: Number(ev.target.value) })} />
          </label>
          <div className={styles.hint}>The dyno breathes the same air: hot air is thinner and closer to knock, and at altitude the barometer is lower before the throttle even opens.</div>

          <div className={styles.faultGrid}>
            {FAULTABLE_SENSORS.filter((s) => !s.needs || !!ecuHw[s.needs]).map((s) => (
              <label key={s.id} className={styles.fault}>
                <span>{s.label}</span>
                <select value={faults[s.id] ?? 'ok'} aria-label={`${s.label} sensor fault`}
                  onChange={(ev) => setSession('faults', { ...faults, [s.id]: ev.target.value })}>
                  <option value="ok">Healthy</option>
                  <option value="bias">{s.id === 'maf' ? 'Dirty wire' : 'Reading high'}</option>
                  <option value="open">Open circuit</option>
                  <option value="short">Short to ground</option>
                </select>
              </label>
            ))}
            <label className={styles.fault}>
              <span>Fuel pump</span>
              <select value={faults.pump ?? 'ok'} aria-label="Fuel pump fault" onChange={(ev) => setSession('faults', { ...faults, pump: ev.target.value })}>
                <option value="ok">Healthy</option><option value="weak">Weak</option>
              </select>
            </label>
            <label className={styles.fault}>
              <span>Oil pump</span>
              <select value={faults.oil ?? 'ok'} aria-label="Oil pump fault" onChange={(ev) => setSession('faults', { ...faults, oil: ev.target.value })}>
                <option value="ok">Healthy</option><option value="low">Worn / low oil</option>
              </select>
            </label>
            <label className={styles.fault}>
              <span>Cooling fan</span>
              <select value={faults.fan ?? 'ok'} aria-label="Cooling fan fault" onChange={(ev) => setSession('faults', { ...faults, fan: ev.target.value })}>
                <option value="ok">Working</option><option value="failed">Failed</option>
              </select>
            </label>
            {deacFitted && (
              <label className={styles.fault}>
                <span>Cylinder deactivation</span>
                <select value={faults.deac ?? 'ok'} aria-label="Cylinder deactivation fault" onChange={(ev) => { const { deac: _was, ...rest } = faults; setSession('faults', ev.target.value === 'ok' ? rest : { ...faults, deac: ev.target.value }); }}>
                  <option value="ok">Working</option><option value="stuck">Cams do not switch</option>
                </select>
              </label>
            )}
            {vvelFitted && (
              <label className={styles.fault}>
                <span>VVEL (valve lift)</span>
                <select value={faults.vvel ?? 'ok'} aria-label="VVEL fault" onChange={(ev) => { const { vvel: _was, ...rest } = faults; setSession('faults', ev.target.value === 'ok' ? rest : { ...faults, vvel: ev.target.value }); }}>
                  <option value="ok">Working</option><option value="relay">Motor has no power</option><option value="sensor">Shaft sensor lost</option>
                </select>
              </label>
            )}
          </div>
          <button type="button" className={styles.chip} onClick={() => setSession('faults', {})}>Clear all faults</button>
        </div>
      </details>

      <ExpandableInfo title="Reading an ECU log">
        A log is the only way to see a controller work: one channel against another, over time. Put boost next to its target and wastegate duty and an overshoot tells you whether the base duty or the integral gain is wrong. Put lambda next to accel enrichment and a stumble on tip-in reads as a lean spike the enrichment did not cover. Put knock retard next to RPM and false knock shows up as retard that tracks engine speed rather than load.
      </ExpandableInfo>
    </Panel>
  );
}
