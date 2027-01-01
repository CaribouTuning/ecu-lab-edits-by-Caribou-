/**
 * What the working screens show when there is no engine to work on: CAREER with no customer's
 * car on the bay, and SANDBOX before an engine is chosen.
 */

import React from 'react';

import { Station, Surface } from '../../desk/Station.jsx';
import deskApps from '../../desk/Apps.module.css';
import { Button } from '../../primitives/Button.jsx';
import { Panel } from '../../primitives/Panel.jsx';
import { EngineStart } from '../build/EngineStart.jsx';

/**
 * CAREER: the bay is empty.
 * @param {{tab: string, onJobs: () => void}} props
 */
export function EmptyBay({ tab, onJobs }) {
  const empty = (
    <div style={{ padding: 16 }}>
      <Panel>
        <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>The bay is empty</div>
        <div style={{ fontSize: 12.5, color: 'var(--ink2)', lineHeight: 1.6, marginBottom: 12 }}>
          There is no customer car to work on. Take one in from the Jobs app.
        </div>
        <Button size="sm" onClick={onJobs}>Open Jobs</Button>
      </Panel>
    </div>
  );
  // At the dyno or the stand, the computer there says so.
  if (tab === 'dyno' || tab === 'live' || tab === 'build') {
    const kind = tab === 'dyno' ? 'dyno' : tab === 'build' ? 'build' : 'stand';
    return <Station kind={kind}><Surface name={`${kind}Monitor`} kind="monitor" label="The bay is empty">{empty}</Surface></Station>;
  }
  return empty;
}

/**
 * SANDBOX with no engine yet: the engine screens have nothing true to show.
 * @param {{tab: string, onBuilt: () => void}} props `onBuilt` runs once an engine is put on the build bench
 */
export function NoEngineYet({ tab, onBuilt }) {
  if (tab === 'dyno' || tab === 'live') {
    return (
      <Station kind={tab === 'dyno' ? 'dyno' : 'stand'}>
        <Surface name={tab === 'dyno' ? 'dynoMonitor' : 'standMonitor'} kind="monitor" label="No engine yet"><div style={{ height: '100%', overflowY: 'auto' }}><EngineStart /></div></Surface>
      </Station>
    );
  }
  return tab === 'build' ? <div className={deskApps.buildPage} data-fill="" role="region" aria-label="Build"><EngineStart onDone={onBuilt} /></div> : <EngineStart />;
}
