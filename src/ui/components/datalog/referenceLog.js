/**
 * The log kept to compare the next one with. It lives beside the store, not in it: it is a view
 * of the viewer's own, gone when the page is closed, and no save carries a log.
 */

import { useSyncExternalStore } from 'react';

/** @type {import('../../../sim/datalog.js').Datalog|null} */
let kept = null;
/** @type {Set<() => void>} */
const listeners = new Set();
const subscribe = (/** @type {() => void} */ l) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** @param {import('../../../sim/datalog.js').Datalog|null} log */
export function keepReference(log) { kept = log; for (const l of listeners) l(); }

/** The kept log, if it runs along the same axis (a pull runs along rpm, the stand along time). */
export function useReference(/** @type {'t'|'rpm'} */ x) {
  const log = useSyncExternalStore(subscribe, () => kept, () => kept);
  return log?.x === x ? log : null;
}
