import { useEffect, useState } from 'react';
import { subscribeRoster } from '@/services/voice/transport';
import { shortNpubLabel } from '@/utils/identity/short-npub';
import type { AuthGate } from './useVoiceRoomGate';

export function useBrowserHosts(relay: string, channel: string, self: string, gate: AuthGate, enabled: boolean) {
  const key = JSON.stringify([relay, channel, self]);
  const [snapshot, setSnapshot] = useState<{ key: string; hosts: string[] }>();
  useEffect(() => {
    if (!enabled || !relay || !self) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void subscribeRoster(`hosted:${channel}`, roster => {
      if (!cancelled) setSnapshot({ key, hosts: roster.map(p => p.pubkey) });
    }, { relayUrl: relay, findHosts: true }).then(unsub => {
      if (cancelled) unsub(); else stop = unsub;
    }).catch(e => console.warn('[voice] host discovery unavailable', e));
    return () => { cancelled = true; stop?.(); };
  }, [enabled, relay, channel, self, key]);
  if (!enabled || gate.phase !== 'ready' || snapshot?.key !== key) return [];
  return snapshot.hosts.filter(pk => pk !== self && (gate.open || gate.members.includes(pk) || gate.admins.includes(pk)))
    .map(pk => ({ pk, label: shortNpubLabel(pk) }));
}
