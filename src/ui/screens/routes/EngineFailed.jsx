/** What the dyno and the engine stand show when the engine on them has failed. */

import React from 'react';

import { FAILURE_MODES } from '../../../sim/index.js';
import { Button } from '../../primitives/Button.jsx';
import { Note } from '../../primitives/Note.jsx';

/**
 * What a failed engine says where it would be run: what broke, and the way back.
 * @param {{part: import('../../../sim/damage.js').Part, onRepair: () => void}} props
 */
export function EngineFailed({ part, onRepair }) {
  const mode = FAILURE_MODES[part];
  return (
    <div style={{ marginBottom: 14 }}>
      <Note tone="danger">
        <strong>Engine failed: {mode.title.toLowerCase()}.</strong> {mode.cause}
        <div style={{ marginTop: 8 }}>
          <Button size="sm" onClick={onRepair}>Rebuild the engine</Button>
        </div>
      </Note>
    </div>
  );
}
