'use client';

import { KIND_REACTION, KIND_ZAP_RECEIPT } from '@/constants/nostr/nip-kinds';

import { useEffect, useMemo, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools/pure';
import { messageZapEntry, type ReceiptEntry } from '@/utils/wallet/zap-events';
import { useBridge, useCurrentRelayUrl } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';

export interface MessageZapTotal {
  totalSats: number;
  announcedSats?: number;
  count: number;
  zappers: Set<string>;
  zapperAmounts: Map<string, number>;
}

export function useMessageZaps(messages: ReadonlyArray<{ id: string; pubkey: string }>, group: string): Map<string, MessageZapTotal> {
  const [receipts, setReceipts] = useState<{ scope: string | null; entries: Map<string, ReceiptEntry> }>(() => ({ scope: null, entries: new Map() }));
  const relay = useCurrentRelayUrl();
  const bridge = useBridge();
  const owner = useMyPubkey();
  const scope = JSON.stringify([owner, relay, group]);

  // Stable key so a re-render of the same id list doesn't re-subscribe.
  const idsKey = useMemo(() => JSON.stringify(messages.map(m => [m.id, m.pubkey]).sort()), [messages]);
  const authors = useMemo(() => new Map<string, string>(JSON.parse(idsKey)), [idsKey]);

  useEffect(() => {
    if (!authors.size || !relay || !bridge) return;
    let active = true;
    const ids = [...authors.keys()];
    const handle = (ev: NostrEvent) => {
      if (!active) return;
      const entry = messageZapEntry(ev, authors, group);
      if (!entry || entry.amountMsat < 1000) return;
      setReceipts((prev) => {
        if (!active) return prev;
        const existing = prev.scope === scope && prev.entries.get(entry.dedupeKey);
        if (existing && (existing.receipt || !entry.receipt)) return prev;
        const next = new Map(prev.scope === scope ? prev.entries : []);
        next.set(entry.dedupeKey, entry);
        if (next.size > 5000) next.delete(next.keys().next().value!);
        return { scope, entries: next };
      });
    };

    const release = bridge.subscribeFilterWatched(
      { kinds: [KIND_REACTION, KIND_ZAP_RECEIPT], '#e': ids }, handle,
    );
    return () => { active = false; release(); };
  }, [authors, group, relay, bridge, scope]);

  return useMemo(() => {
    const out = new Map<string, MessageZapTotal>();
    if (receipts.scope !== scope) return out;
    for (const r of receipts.entries.values()) {
      if (!authors.has(r.messageId)) continue;
      let entry = out.get(r.messageId);
      if (!entry) {
        entry = { totalSats: 0, count: 0, zappers: new Set(), zapperAmounts: new Map() };
        out.set(r.messageId, entry);
      }
      const sats = Math.floor(r.amountMsat / 1000);
      if (!r.receipt) entry.announcedSats = (entry.announcedSats ?? 0) + sats;
      entry.totalSats += sats;
      entry.count += 1;
      entry.zappers.add(r.senderPubkey);
      entry.zapperAmounts.set(r.senderPubkey, (entry.zapperAmounts.get(r.senderPubkey) ?? 0) + sats);
    }
    return out;
  }, [receipts, scope, authors]);
}
