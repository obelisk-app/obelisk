import { useMemo } from 'react';
import { useConfiguredRelays } from '@/services/nostr-bridge';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import { SUGGESTED_RELAYS } from '@/services/relay/relay-info';

export function useAddRelay() {
  const configured = useConfiguredRelays();
  const configuredSet = useMemo(() => new Set(configured.map(normalizeRelayUrl)), [configured]);
  const isConfigured = (url: string) => configuredSet.has(normalizeRelayUrl(url));
  const communities = [...SUGGESTED_RELAYS].sort((a, b) => Number(isConfigured(a.url)) - Number(isConfigured(b.url)));
  return { isConfigured, communities };
}
