import { useSyncExternalStore } from 'react';

function subscribe(notify: () => void) {
  window.addEventListener('hashchange', notify);
  window.addEventListener('popstate', notify);
  return () => {
    window.removeEventListener('hashchange', notify);
    window.removeEventListener('popstate', notify);
  };
}

/** Fragments survive reloads without adding query variants to prerendered guides. */
export function useGuideReturn(slug: string, featureId?: string) {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => '');
  if (hash === '#from-learn') return `/#learn-${slug}`;
  return hash === '#from-features' && featureId ? `/#feature-${featureId}` : null;
}
