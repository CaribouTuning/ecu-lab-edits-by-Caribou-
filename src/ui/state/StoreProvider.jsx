/**
 * The store's React binding.
 *
 * One `useReducer`, one context carrying `[state, dispatch]`, and four hooks —
 * `useBuild`, `useTune`, `useSession`, `useHistory` — that each select their own
 * slice. Consumers see the per-slice split the design doc specifies; internally it
 * stays one state tree, for the reasons in reducer.js's file header (cross-slice
 * actions like SET_TABLE, and APPLY_PRESET/RESET_TO_STOCK, must land in a single
 * pass).
 */

import React, { createContext, useContext, useReducer, useRef } from 'react';

import { makeInitialState } from './initialState.js';
import { shopReducer } from './shopReducer.js';

/** @typedef {import('./initialState.js').StoreState} StoreState */
/** @typedef {import('./initialState.js').BuildState} BuildState */
/** @typedef {import('./initialState.js').TuneState} TuneState */
/** @typedef {import('./initialState.js').SessionState} SessionState */
/** @typedef {import('./initialState.js').HistoryState} HistoryState */
/** @typedef {import('./reducer.js').StoreAction} StoreAction */

/** @typedef {[StoreState, React.Dispatch<StoreAction>]} StoreContextValue */

/** @type {React.Context<StoreContextValue|null>} */
const StoreContext = createContext(null);
/** The store as it is now, for work that finishes later: see `useStoreNow`. @type {React.Context<{current: StoreState}|null>} */
const NowContext = createContext(null);

/**
 * Wraps its children in the store. Mount once, at the app root.
 *
 * `init` is for a sandbox, never the app: the tutorial mounts real screens inside a
 * store of their own, seeded with a demo engine's pull, so what a player clicks in a
 * tutorial snippet can never touch their own build or tune.
 *
 * `blank` is the app's own first launch (see makeInitialState): no engine chosen yet.
 *
 * @param {{children: React.ReactNode, init?: (state: StoreState) => StoreState, blank?: boolean}} props
 * @returns {React.ReactElement}
 */
export function StoreProvider({ children, init, blank = false }) {
  // The third argument makes this LAZY init: makeInitialState() runs once, on
  // mount, rather than being recomputed (and thrown away) on every render.
  const [state, dispatch] = useReducer(shopReducer, init, (seed) => (seed ? seed(makeInitialState({ blank })) : makeInitialState({ blank })));
  /** @type {StoreContextValue} */
  const value = [state, dispatch];
  const now = useRef(state);
  now.current = state;
  return (
    <NowContext.Provider value={now}>
      <StoreContext.Provider value={value}>
        {children}
      </StoreContext.Provider>
    </NowContext.Provider>
  );
}

/**
 * Reads the whole store. Throws outside a StoreProvider rather than silently handing
 * back `undefined` — that failure needs to surface here, not as a crash three
 * components away when something destructures a slice off `undefined`.
 * @returns {StoreContextValue}
 */
function useStore() {
  const ctx = useContext(StoreContext);
  if (ctx === null) {
    throw new Error(
      'useStore (and useBuild/useTune/useSession) must be called from inside <StoreProvider>.',
    );
  }
  return ctx;
}

/**
 * The store as it is when asked, not as it was when a component last drew: work that waits on the
 * simulator worker reads it when the answer comes, even if its own screen has gone by then.
 * @returns {() => StoreState}
 */
export function useStoreNow() {
  const now = useContext(NowContext);
  if (now === null) throw new Error('useStoreNow must be called from inside <StoreProvider>.');
  return () => now.current;
}

/**
 * The BUILD slice: hardware and ECU configuration.
 * @returns {[BuildState, React.Dispatch<StoreAction>]}
 */
export function useBuild() {
  const [state, dispatch] = useStore();
  return [state.build, dispatch];
}

/**
 * The TUNE slice: calibration tables and the unsaved-work flag.
 * @returns {[TuneState, React.Dispatch<StoreAction>]}
 */
export function useTune() {
  const [state, dispatch] = useStore();
  return [state.tune, dispatch];
}

/**
 * The SESSION slice: run results, scores, wear, the live-engine model and onboarding
 * progress.
 * @returns {[SessionState, React.Dispatch<StoreAction>]}
 */
export function useSession() {
  const [state, dispatch] = useStore();
  return [state.session, dispatch];
}

/**
 * The career shop's save (null until the shop has been opened this session).
 * @returns {[import('../career/shop.js').Career|null, React.Dispatch<StoreAction>]}
 */
export function useCareer() {
  const [state, dispatch] = useStore();
  return [state.career, dispatch];
}

/**
 * Which sandbox challenges have been passed.
 * @returns {[{passed: string[]}, React.Dispatch<StoreAction>]}
 */
export function useChallenges() {
  const [state, dispatch] = useStore();
  return [state.challenges, dispatch];
}

/**
 * SANDBOX's car and bench while CAREER has the store, or null in SANDBOX.
 * @returns {{build: any, tune: any, session: any}|null}
 */
export function useSandboxStash() {
  const [state] = useStore();
  return state.stash?.sandbox ?? null;
}

/**
 * The HISTORY slice: the undo and redo stacks.
 * @returns {[HistoryState, React.Dispatch<StoreAction>]}
 */
export function useHistory() {
  const [state, dispatch] = useStore();
  return [state.history, dispatch];
}
