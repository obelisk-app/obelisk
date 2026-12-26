'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { useCurrentRelayUrl, type JsMessage } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';
import { useChatStore } from '@/store/chat';
import { useReadStateStore } from '@/store/read-state';
import { useNotificationsStore } from '@/store/notifications';
import { buildAuthorIndex, isReplyToMe } from '@/services/read-state/replies';
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { MENTION_SEEN_THRESHOLD, MENTION_SEEN_VIEWPORT_SHARE, MENTION_SEEN_DWELL_MS } from '@/constants/read-state/mention-seen';

const THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);

function watching(group: string) {
  return document.visibilityState === 'visible' && document.hasFocus() && useChatStore.getState().activeChannelId === group;
}

/** A visible row acknowledges just its ID. Reaching the actual end also
 * advances the shared cursor. Live appends never reset another row's dwell. */
export function useMentionSeen(ref: RefObject<HTMLElement | null>, group: string, messages: readonly JsMessage[]) {
  const relay = useCurrentRelayUrl();
  const owner = useMyPubkey();
  const active = useChatStore(s => s.activeChannelId === group);
  const latest = useRef(messages);
  useEffect(() => { latest.current = messages; }, [messages]);

  useEffect(() => {
    const root = ref.current;
    if (!root || !owner || !active || !relay || typeof IntersectionObserver === 'undefined') return;
    const key = relayChannelKey(relay, group);
    const visible = new Map<Element, number>();
    // A tall row can be readable for a long time before its end comes into
    // view. Give the bottom its own dwell, independent of that row's receipt.
    let endId: string | undefined;
    let endDue = Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    function updateEnd() {
      const id = latest.current.at(-1)?.id;
      const bottom = id && [...visible.keys()].some(row => row.getAttribute('data-msg-id') === id)
        && root && root.scrollHeight - root.scrollTop - root.clientHeight <= 24;
      const next = bottom ? id : undefined;
      if (endId === next) return;
      endId = next;
      endDue = next ? Date.now() + MENTION_SEEN_DWELL_MS : Infinity;
    }
    function schedule() {
      clearTimeout(timer);
      if (stopped || !watching(group)) return;
      updateEnd();
      const due = Math.min(endDue, ...visible.values());
      if (Number.isFinite(due)) timer = setTimeout(commit, Math.max(0, due - Date.now()));
    }
    function commit() {
      if (stopped || !root?.isConnected || !watching(group) || !relay || !owner) return;
      const ids = new Set<string>();
      for (const [row, due] of visible) {
        if (!root.contains(row)) { visible.delete(row); continue; }
        if (due > Date.now()) continue;
        ids.add((row as HTMLElement).dataset.msgId!);
        visible.set(row, Infinity);
      }
      updateEnd();
      const list = latest.current;
      const state = useReadStateStore.getState();
      const receipts = state.channelReads[key];
      const fresh = list.filter(m => ids.has(m.id) && m.pubkey !== owner && receipts?.[m.id] !== m.createdAt * 1000);
      const seen = Object.fromEntries(fresh.map(m => [m.id, m.createdAt * 1000]));
      // An outgoing final row may have appeared after the incoming one was
      // seen. It cannot acknowledge an incoming message we never witnessed.
      const atEnd = endId && (endDue <= Date.now() || endDue === Infinity);
      if (atEnd) endDue = Infinity;
      const incoming = atEnd && list.findLast(m => m.pubkey !== owner);
      const through = incoming && (ids.has(incoming.id) || receipts?.[incoming.id] === incoming.createdAt * 1000)
        ? Math.min(Date.now(), incoming.createdAt * 1000) : 0;
      if (through > (state.groupCursors[key] ?? 0) || fresh.length) {
        let authors: ReturnType<typeof buildAuthorIndex> | undefined;
        const pings = fresh.filter(m => m.mentions.includes(owner) || (m.replyToId && isReplyToMe(m, authors ??= buildAuthorIndex(list), owner)));
        state.readChannelRows(key, seen, through, pings.map(m => m.id));
      }
      useNotificationsStore.getState().markMentionsSeen(relay, group, ids);
      schedule();
    }
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const height = entry.rootBounds?.height ?? root.clientHeight;
        const tall = height > 0 && entry.intersectionRect.height >= height * MENTION_SEEN_VIEWPORT_SHARE;
        if (entry.isIntersecting && (entry.intersectionRatio >= MENTION_SEEN_THRESHOLD || tall)) {
          if (!visible.has(entry.target)) visible.set(entry.target, Date.now() + MENTION_SEEN_DWELL_MS);
        } else visible.delete(entry.target);
      }
      schedule();
    }, { root, threshold: THRESHOLDS });
    const observe = (node: Node) => {
      if (node instanceof HTMLElement && node.dataset.msgId) io.observe(node);
    };
    root.querySelectorAll('[data-msg-id]').forEach(observe);
    const rows = new MutationObserver(records => {
      for (const record of records) {
        record.removedNodes.forEach(node => {
          if (node instanceof HTMLElement && node.dataset.msgId) { visible.delete(node); io.unobserve(node); }
        });
        record.addedNodes.forEach(observe);
      }
      schedule();
    });
    rows.observe(root, { childList: true });
    const reset = () => {
      endId = undefined;
      endDue = Infinity;
      for (const row of visible.keys()) visible.set(row, Date.now() + MENTION_SEEN_DWELL_MS);
      schedule();
    };
    const scrollEnd = () => {
      if (endId || root.scrollHeight - root.scrollTop - root.clientHeight <= 24) schedule();
    };
    root.addEventListener('scroll', scrollEnd, { passive: true });
    window.addEventListener('focus', reset);
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      stopped = true;
      clearTimeout(timer);
      io.disconnect(); rows.disconnect();
      root.removeEventListener('scroll', scrollEnd);
      window.removeEventListener('focus', reset);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [ref, active, group, owner, relay]);
}
