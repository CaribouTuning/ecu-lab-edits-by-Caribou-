/**
 * LIVE: the run stand, the engine started and run in real time.
 *
 * The same engine as the build bench's, plumbed to run: its computer's run screens, and the
 * start switch and the throttle on its control box.
 */

import React from 'react';

import { LiveBars, LivePhysics } from '../../desk/BenchScreens.jsx';
import { StandConsole, StandStatus } from '../../desk/Consoles.jsx';
import { Computer, Station, Surface } from '../../desk/Station.jsx';
import { LiveEcuPanel } from '../dash/LiveEcuPanel.jsx';
import { LiveGauges } from '../dash/LiveScreen.jsx';
import { EngineFailed } from './EngineFailed.jsx';

/**
 * @param {{
 *   standScreen: string,
 *   setStandScreen: (id: string) => void,
 *   engineDerived: any,
 *   tachFullScaleRpm: number,
 *   blown: import('../../../sim/damage.js').Part|null,
 *   repairEngine: () => void,
 *   startEngine: () => void,
 *   stopEngine: () => void,
 *   toggleSound: () => void,
 *   setThrottleInput: (pct: number) => void,
 *   testSound: () => void,
 * }} props
 */
export function LiveRoute({
  standScreen, setStandScreen, engineDerived, tachFullScaleRpm, blown, repairEngine,
  startEngine, stopEngine, toggleSound, setThrottleInput, testSound,
}) {
  return (
    <Station kind="stand">
      <Surface name="standMonitor" kind="monitor" label="Engine computer">
        <Computer
          label="Engine computer" current={standScreen} onScreen={setStandScreen}
          title="Engine stand" look="stand" status={<StandStatus />}
          screens={[{ id: 'bars', label: 'Run' }, { id: 'sensors', label: 'Sensors' }, { id: 'ecu', label: 'ECU' }, { id: 'physics', label: 'Physics' }]}
        >
          {blown && <EngineFailed part={blown} onRepair={repairEngine} />}
          {standScreen === 'bars' && <LiveBars fullScaleRpm={tachFullScaleRpm} redline={engineDerived.redline} />}
          {standScreen === 'sensors' && <LiveGauges />}
          {standScreen === 'ecu' && <LiveEcuPanel />}
          {standScreen === 'physics' && <LivePhysics derived={engineDerived} />}
        </Computer>
      </Surface>
      <Surface name="standConsole" kind="console" label="Engine controls">
        <StandConsole onStart={startEngine} onStop={stopEngine} onToggleSound={toggleSound} onThrottle={setThrottleInput} onTestSound={testSound} failed={!!blown} />
      </Surface>
    </Station>
  );
}
