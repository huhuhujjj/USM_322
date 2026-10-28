import { EVENTS } from './bus.js';

export function createStore(bus, initialState) {
  let state = initialState;
  function replace(next) {
    // Notify all screens after every state change, including in-place updates.
    state = next;
    bus.emit(EVENTS.STATE_CHANGED, state);
    return state;
  }
  return {
    get() { return state; },
    set(patch) { return replace({ ...state, ...patch }); },
    update(mutator) {
      mutator(state);
      return replace(state);
    },
    replace
  };
}
