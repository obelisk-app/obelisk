'use client';

import { useSyncExternalStore } from 'react';

// All the rows of a feed or search share the same two browser listeners.
const listeners = new Set<() => void>();
function notify() { for (const listener of listeners) listener(); }
function subscribe(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener('online', notify);
    window.addEventListener('offline', notify);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener('online', notify);
      window.removeEventListener('offline', notify);
    }
  };
}

/** A positive signal permits a lookup; it cannot guarantee a relay will answer. */
export function useBrowserOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine !== false, () => true);
}
