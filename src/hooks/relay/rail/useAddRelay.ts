import { useMemo } from 'react';
import { useConfiguredRelays } from '@/services/nostr-bridge';

export function useAddRelay() {
  const configured = useConfiguredRelays();
  const configuredSet = useMemo(() => new Set(configured), [configured]);
  return {
    isConfigured: (url: string) => configuredSet.has(url),
  };
}
