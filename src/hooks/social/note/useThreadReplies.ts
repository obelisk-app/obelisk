'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import type { NoteScope } from '@/services/social/note-preview';
import { firstReplyPages, readReplyPages, type ReplyPage } from '@/services/social/thread-replies';
import { replyExpiry, threadParent, threadRows, type ReplyOrder } from '@/utils/social/thread-replies';

const capacity = 1000;
const step = 24;
function start(key: string, request: ReplyPage[], online: boolean) {
  return {
    key, request, online, next: [] as ReplyPage[], failed: [] as ReplyPage[], limited: false,
    records: new Map<string, NostrEvent>(), removed: new Set<string>(), expanded: new Set<string>(),
    limit: step, order: 'recent' as ReplyOrder,
  };
}
type State = ReturnType<typeof start>;

function merge(state: State, batch: NostrEvent[]) {
  const records = new Map(state.records);
  for (const note of batch) {
    if (records.size >= capacity) break;
    if (!state.removed.has(note.id)) records.set(note.id, note);
  }
  return { ...state, records };
}

/** Keep the reader and its composer usable while each relay finishes. Local
 * sorting, expanding and showing more of a batch never issue another read. */
export function useThreadReplies(root: NostrEvent | null, scope: NoteScope, online: boolean, hidden: ReadonlySet<string>) {
  const key = `${scope.key}:${root?.id ?? ''}`;
  const first = useMemo(() => root ? firstReplyPages(root, scope.relays) : [], [root, scope.relays]);
  const [state, setState] = useState(() => start(key, first, online));
  if (state.key !== key) setState(start(key, first, online));
  else if (state.online !== online) {
    // A reconnect can restart a cancelled query, including an older page.
    if (online && !state.request.length) setState({ ...state, online, request: first, failed: [], next: [], limited: false });
    else setState({ ...state, online });
  }
  const update = useCallback((change: (s: State) => State) => {
    setState(s => s.key === key ? change(s) : s);
  }, [key]);
  const { request, records, removed, expanded, limit, order } = state;
  useEffect(() => {
    if (!online || !root || !request.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    void readReplyPages(root, request, signal, events => {
      update(s => s.request === request ? merge(s, events) : s);
    }).then(page => {
      if (!signal.aborted) update(s => s.request !== request ? s : {
        ...s, request: [], next: [...s.next, ...page.next], failed: [...s.failed, ...page.failed], limited: s.limited || page.limited,
      });
    });
    return () => controller.abort();
  }, [online, root, request, update]);

  // One timer for the whole thread, including collapsed branches.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => {
      const now = Date.now();
      let next = Infinity;
      const expired: string[] = [];
      for (const note of records.values()) {
        const time = replyExpiry(note) * 1000;
        if (time <= now) expired.push(note.id);
        else next = Math.min(next, time);
      }
      if (expired.length) update(s => {
        const remaining = new Map(s.records);
        for (const id of expired) remaining.delete(id);
        return { ...s, records: remaining };
      });
      else if (Number.isFinite(next)) timer = setTimeout(expire, Math.min(2147483647, next - now));
    };
    expire();
    return () => clearTimeout(timer);
  }, [records, update]);

  const visible = useMemo(() => root ? threadRows(root, records.values(), hidden, expanded, order, limit)
    : { rows: [], replies: [], more: false }, [root, records, hidden, expanded, order, limit]);
  const busy = online && request.length > 0;
  const full = records.size >= capacity;
  const retry = !busy && online && !full && state.failed.length > 0;
  const fetchMore = !busy && online && !full && state.next.length > 0;
  const removeReply = useCallback((id: string) => update(s => {
    const records = new Map(s.records);
    records.delete(id);
    return { ...s, records, removed: new Set(s.removed).add(id) };
  }), [update]);
  return {
    ...visible, order, busy, retry, offline: !online || !first.length, limited: full || state.limited,
    more: visible.more || fetchMore, removeReply,
    empty: !busy && !retry && online && !!first.length && !visible.rows.length && !fetchMore && !state.limited && !full,
    changeOrder: (order: ReplyOrder) => update(s => ({ ...s, order })),
    toggle: (id: string) => update(s => {
      const expanded = new Set(s.expanded);
      if (!expanded.delete(id)) expanded.add(id);
      return { ...s, expanded };
    }),
    loadMore: () => update(s => visible.more ? { ...s, limit: s.limit + step }
      : fetchMore && !s.request.length ? { ...s, request: s.next, next: [] } : s),
    retryRead: () => update(s => retry && !s.request.length ? { ...s, request: s.failed, failed: [] } : s),
    addReply: (note: NostrEvent) => {
      if (!root || removed.has(note.id) || note.pubkey !== scope.account || threadParent(root, note) !== root.id) return;
      update(s => ({ ...merge(s, [note]), order: 'recent' }));
    },
  };
}
