import { useEffect, useRef, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import { useModerationStore } from '@/store/moderation';
import { querySocial } from '@/services/social/pool';
import { watchPullToRefresh } from '@/services/social/feed-scroll';
import { interactionsFor, type Interaction } from '@/utils/social/activity';
import { KIND_REACTION, KIND_EVENT_DELETION, KIND_ZAP_RECEIPT, KIND_TEXT_NOTE, KIND_LONG_FORM, KIND_PICTURE, KIND_VIDEO, KIND_SHORT_VIDEO, KIND_COMMENT, KIND_FILE_METADATA, KIND_HIGHLIGHT } from '@/constants/nostr/nip-kinds';

export function useInteractionHistory() {
  const owner = useMyPubkey();
  const relays = usePreferences().socialRelays;
  const muted = useModerationStore(s => s.mutedPubkeys);
  const blocked = useModerationStore(s => s.blockedPubkeys);
  const [type, setType] = useState<Interaction['type'] | 'community'>('likes');
  const [revision, bump] = useState(0);
  const scope = JSON.stringify([owner, useSessionGeneration(), relays, revision, type]);
  const [opened, setOpened] = useState<{ scope: string; note: string | NostrEvent }>();
  const reader = opened?.scope === scope ? opened.note : undefined;
  const setReader = (note?: string | NostrEvent) => setOpened(note ? { scope, note } : undefined);
  const [page, setPage] = useState<{ scope: string; items: Interaction[]; posts: Map<string, NostrEvent>; failed?: boolean }>();
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  useEffect(() => {
    if (!ref.current) return;
    return watchPullToRefresh(ref.current, () => bump(n => n + 1), last);
  }, []);
  useEffect(() => {
    if (!owner || !relays.length || type === 'community') return;
    const controller = new AbortController();
    const read = { signal: controller.signal };
    async function load(account: string) {
      const filter = type === 'zaps' ? { '#P': [account], kinds: [KIND_ZAP_RECEIPT], limit: 100 }
        : { authors: [account], kinds: [KIND_REACTION, KIND_EVENT_DELETION], limit: 200 };
      const events = await querySocial([filter], { relays, timeoutMs: 6000, read });
      if (read.signal.aborted) return;
      const items = interactionsFor(account, events).filter(item => item.type === type).slice(0, 100);
      const ids = [...new Set(items.map(item => item.target))];
      const kinds = [KIND_TEXT_NOTE, KIND_COMMENT, KIND_LONG_FORM, KIND_PICTURE, KIND_VIDEO, KIND_SHORT_VIDEO, KIND_FILE_METADATA, KIND_HIGHLIGHT];
      const batch = ids.length ? await querySocial([{ ids, kinds, limit: ids.length }], { relays, timeoutMs: 6000, read }).catch(() => []) : [];
      const posts = new Map(batch.filter(e => ids.includes(e.id) && kinds.includes(e.kind) && !e.tags.some(t => t[0] === 'h')).map(e => [e.id, e]));
      if (!read.signal.aborted) setPage({ scope, items, posts });
    }
    void load(owner).catch(() => { if (!read.signal.aborted) setPage({ scope, items: [], posts: new Map(), failed: true }); });
    return () => controller.abort();
  }, [scope, owner, relays, type]);
  const active = page?.scope === scope ? page : undefined;
  const rows = (active?.items ?? []).flatMap(item => {
    const note = active?.posts.get(item.target);
    return note && (blocked.includes(note.pubkey) || muted.includes(note.pubkey)) ? [] : [{ ...item, note }];
  });
  return { rows, ref, type, setType, revision, reader, setReader, failed: active?.failed, loading: type !== 'community' && !!owner && !!relays.length && !active, retry: () => bump(n => n + 1) };
}
