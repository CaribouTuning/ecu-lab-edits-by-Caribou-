/**
 * A factory turbo engine held on its torque limit settles in LIVE where its own dyno pull runs:
 * spark catches the first moment, then the wastegate takes it over and the spark comes back.
 */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { at, runLive } from './ecuHarness.js';

describe('the torque limit in LIVE', () => {
  it.each(['b58-m0', 'n54'])('%s: full throttle at 5000 RPM ends at the pull\'s boost and spark', (id) => {
    const rig = S.buildRig({ preset: id });
    const p = at(rig.pull(100), 5000);
    const { rows } = runLive(rig, { seconds: 13, pedal: (t) => (t > 4 ? 100 : 0), holdRpm: 5000 });
    const end = rows[rows.length - 1];
    expect(Math.abs(end.map - p.map)).toBeLessThan(8);
    expect(Math.abs(end.timing - p.timing)).toBeLessThan(2);
    // And the spark did answer first.
    expect(Math.min(...rows.filter((r) => r.t > 4.3 && r.t < 7).map((r) => r.timing))).toBeLessThan(p.timing - 3);
  }, 60_000);
});
