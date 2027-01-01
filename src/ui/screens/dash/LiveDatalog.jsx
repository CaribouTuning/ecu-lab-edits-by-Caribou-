/**
 * The engine stand's recording in the datalog viewer: the last minute, following the newest row
 * until it is paused. Only the channels the engine on the stand has are offered.
 */

import React from 'react';

import { ecuHardwareOf, FUEL_ERROR, liveDatalog, logToCsv } from '../../../sim/index.js';
import { DatalogPanel } from '../../components/datalog/DatalogPanel.jsx';
import { downloadCsv } from '../../components/dynoCsv.js';
import { Button } from '../../primitives/Button.jsx';
import { useBuild, useSession, useTune } from '../../state/StoreProvider.jsx';

/** @type {any[]} */
const NONE = [];

/** @returns {React.ReactElement} */
export function LiveDatalog() {
  const [session] = useSession();
  const [build] = useBuild();
  const [tune] = useTune();
  const [paused, setPaused] = React.useState(/** @type {any[]|null} */ (null));
  const rows = paused ?? /** @type {any} */ (session.live)?.ecu?.log ?? NONE;

  const learnOn = !!tune.ecu?.ignition?.knockLearnEnabled;
  const fits = React.useMemo(() => {
    const hw = /** @type {any} */ (ecuHardwareOf(build));
    const blower = !build.turboOn && !!build.blowerId;
    /** @type {Record<string, boolean>} */
    const has = {
      knockLearn: !!hw.gmKnockLearn && learnOn, nitrous: !!build.nitrous, bottle: !!build.nitrous,
      blowerRpm: blower, portPw: !!hw.portKit, portDuty: !!hw.portKit,
    };
    // The list's own marks: a channel only an engine with that hardware logs.
    return (/** @type {any} */ c) => (has[c.id] ?? true) && (!c.lift || !!hw.vvel) && (!c.lobes || !!hw.lobes) && (!c.deac || !!hw.deac) && (!c.sequential || !!hw.sequential)
      && (!c.airMeter || !!hw.airMeter) && (!c.direct || !!hw.directPump);
  }, [build, learnOn]);
  const log = React.useMemo(() => liveDatalog(rows, 'Engine stand', fits), [rows, fits]);

  return (
    <DatalogPanel log={log} follow={!paused} empty="The logger records every channel 20 times a second and keeps the last 60 seconds."
      tools={(
        <>
          <Button size="sm" variant="ghost" aria-pressed={!!paused} onClick={() => setPaused(paused ? null : rows)}>{paused ? 'Resume' : 'Pause'}</Button>
          <Button size="sm" variant="ghost" disabled={!rows.length}
            onClick={() => downloadCsv(logToCsv(log.rows, [{ id: 't', label: 'Time', unit: 's' }, ...log.channels.filter((c) => c.id !== FUEL_ERROR.id)]), 'ecu-lab-live-log.csv')}>Export CSV</Button>
        </>
      )} />
  );
}
