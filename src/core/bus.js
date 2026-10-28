export function createBus() {
  const channels = new Map();
  return {
    on(evt, fn) {
      if (!channels.has(evt)) channels.set(evt, new Set());
      channels.get(evt).add(fn);
    },
    emit(evt, payload) {
      const set = channels.get(evt);
      if (!set) return;
      [...set].forEach(fn => {
        try { fn(payload); } catch (err) { console.error('[bus] ' + evt, err); }
      });
    }
  };
}

export const EVENTS = {
  STATE_CHANGED: 'state:changed'
};
