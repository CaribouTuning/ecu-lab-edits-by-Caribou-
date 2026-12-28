/**
 * The app's reducer: reducer.js, plus the one action that needs the shop's own rules. A customer's
 * car is built through reducer.js itself (career/cars.js), so handling it there would be a circle,
 * and would carry every job in the game into the simulator worker.
 */

import { accept } from '../career/shop.js';

import { ACTIONS, reducer } from './reducer.js';

/**
 * @param {import('./initialState.js').StoreState} state
 * @param {import('./reducer.js').StoreAction} action
 * @returns {import('./initialState.js').StoreState}
 */
export function shopReducer(state, action) {
  if (action.type !== ACTIONS.ACCEPT_JOB) return reducer(state, action);
  // Accepted into the shop as it is now: what was bought, or taken, while the car was on its way stays.
  const career = state.career && accept(state.career, action.id);
  return !career || career === state.career ? state : reducer(state, { type: ACTIONS.CAREER_UPDATE, career });
}
