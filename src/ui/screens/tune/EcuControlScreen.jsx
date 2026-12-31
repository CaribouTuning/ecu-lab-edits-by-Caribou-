/**
 * TUNE's engine management views that have no base table of their own — BOOST, VVT,
 * IDLE, PROTECT and TORQUE — each a live status strip over its settings.
 *
 * The status strip reads the running engine, so a tuner sees what the controller is
 * doing while they change how it does it. Nothing here computes anything: the values
 * come from the ECU's own state in the LIVE model.
 */

import React from 'react';

import { VVT_OPTS } from '../../../sim/index.js';
import { BoostTargetEditor } from '../../components/BoostTargetEditor.jsx';
import { EcuSection } from '../../components/ecu/EcuSection.jsx';
import { Note } from '../../primitives/Note.jsx';
import { StatTile } from '../../primitives/StatTile.jsx';
import { useBuild, useSession } from '../../state/StoreProvider.jsx';

import styles from './EcuControlScreen.module.css';
import { useUnits } from '../../units.js';


/**
 * @param {object} props
 * @param {'boost'|'vvt'|'idle'|'protect'|'torque'|'nitrous'} props.section
 * @param {string} props.title
 * @param {React.ElementType} props.icon
 * @param {Record<string, number>|null} props.liveVars
 * @returns {React.ReactElement}
 */
export function EcuControlScreen({ section, title, icon, liveVars }) {
  const [build] = useBuild();
  const [session] = useSession();
  const U = useUnits();
  const live = session.live;
  const e = live?.ecu;
  const row = e?.log?.[e.log.length - 1];
  const running = !!(live?.running && row);
  const vvt = VVT_OPTS.find((o) => o.id === (build.engineConfig?.vvt ?? 'none')) ?? VVT_OPTS[0];

  const tiles = {
    boost: running && build.turboOn ? [
      ['Boost', U.boost(row.boost).toFixed(U.boostDecimals), U.boostUnit], ['Target', U.boost(row.boostTarget).toFixed(U.boostDecimals), U.boostUnit],
      ['Wastegate', row.wgDuty.toFixed(0), '%'],
    ] : null,
    vvt: running && vvt.intake ? [
      ['Intake cam', row.camIn.toFixed(1), '°'], ['Target', row.camInTarget.toFixed(1), '°'],
      row.vvel != null ? ['VVEL', `${row.vvel.toFixed(1)} / ${row.vvelTarget.toFixed(1)}`, '°cam'] : ['Exhaust cam', row.camEx.toFixed(1), '°'],
      ...(row.cylinders != null ? [['Cylinders', String(row.cylinders), 'firing']] : []),
      ...(row.lobe != null ? [['Cam lobes', row.lobe === 1 ? 'small' : 'full', '']] : []),
      ...(row.vvel != null ? [['Valve lift', row.vvelLift.toFixed(1), 'mm'], ['Load', (row.airLoad ?? 0).toFixed(0), 'kPa'], ['Blade', (row.blade ?? 0).toFixed(0), '%']] : []),
    ] : null,
    idle: running ? [
      ['Engine', String(row.rpm), 'rpm'], ['Target', String(row.idleTarget), 'rpm'],
      ['Idle air', row.idleAir.toFixed(1), '%'],
    ] : null,
    protect: running ? [
      ['Active', e.protect.length ? e.protect.join(', ') : 'none', ''],
      ['Limp', e.limp ?? 'no', ''],
    ] : null,
    torque: running ? [
      ['Crank torque', String(row.torque), 'Nm'], ['Spark', row.timing.toFixed(1), '°'],
      ['Pedal', String(row.pedal), '%'], ['Throttle', row.throttle.toFixed(0), '%'],
    ] : null,
    nitrous: running && build.nitrous ? [
      ['Nitrous', U.massFlow(row.nitrous).toFixed(2), U.massFlowUnit], row.bottle > 0 ? ['Bottle', U.metric ? U.boost(row.bottle).toFixed(0) : String(row.bottle), U.boostUnit] : ['Bottle', 'empty', ''],
      ['Spark', row.timing.toFixed(1), '°'],
    ] : null,
  }[section];

  return (
    <div className={styles.wrap}>
      {tiles && (
        <div className={styles.tiles} aria-label="Live">
          {tiles.map(([label, value, unit]) => (
            <StatTile key={label} label={label} value={value} unit={unit} />
          ))}
        </div>
      )}
      {section === 'boost' && !build.turboOn && (
        <div className={styles.note}><Note>{build.blowerId
          ? 'A supercharger has no wastegate for these settings to drive: its boost is set by its pulley, on BUILD → INDUCTION. Overboost protection works against the wastegate target too, so it does not act on a supercharger; knock control and the rev limiter still do.'
          : 'No turbo fitted. Fit one on BUILD → INDUCTION, and its boost target and these settings appear here.'}</Note></div>
      )}
      {section === 'boost' && build.turboOn && <div className={styles.note}><BoostTargetEditor /></div>}
      {section === 'nitrous' && !build.nitrous && (
        <div className={styles.note}><Note>No nitrous kit fitted: these settings take effect once one is, on BUILD → INDUCTION.</Note></div>
      )}
      {section === 'vvt' && !vvt.intake && (
        <div className={styles.note}><Note>This engine has fixed cams. Fit cam phasers on BUILD → HEADS AND CAM and the targets below start moving the valve events.</Note></div>
      )}
      {section === 'vvt' && build.engineConfig?.lift?.type === 'continuous' && (
        <div className={styles.note}><Note>VVEL: this engine meters its air with the intake valves. The pedal asks for air, the VVEL table sets how far the valves open for it, and the throttle blade makes up the rest. Every table on this engine is read by load, the air it is taking against the most it takes at that speed, because the manifold can sit near outside pressure at light load. Change VVEL and the VE table is out: pull and use Correct VE from logs.</Note></div>
      )}
      <EcuSection section={section} title={title} icon={icon} liveVars={liveVars} />
    </div>
  );
}
