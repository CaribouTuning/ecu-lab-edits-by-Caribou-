/** Which log view is laid over TUNE's tables, kept as the player moves between them. */

import { useSyncExternalStore } from 'react';

/** @typedef {{view: import('./logOverlay.js').LogView, minHits: number}} OverlayChoice */

/** @type {OverlayChoice} */
let choice = { view: 'off', minHits: 0 };
/** @type {Set<() => void>} */
const listeners = new Set();
const subscribe = (/** @type {() => void} */ l) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** @param {Partial<OverlayChoice>} patch */
export function chooseOverlay(patch) { choice = { ...choice, ...patch }; for (const l of listeners) l(); }

export const useOverlayChoice = () => useSyncExternalStore(subscribe, () => choice, () => choice);
