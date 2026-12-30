'use client';

import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { useMessageJump } from '@/hooks/chat/timeline/useMessageJump';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useLoadEarlier, type JsMessage } from '@/services/nostr-bridge';
import { useReadStateStore } from '@/store/read-state';
import { useChatStore } from '@/store/chat';
import { channelScrollPositionKey } from '@/utils/chat/timeline/channel-scroll-position';
import { channelInitialAnchorFromCursor } from '@/utils/chat/timeline/channel-scroll-anchor';
import { useChannelScrollPosition } from '@/hooks/chat/timeline/useChannelScrollPosition';
import { useHistoryPagination } from '@/hooks/chat/timeline/useHistoryPagination';

/**
 * The desktop channel's scroll viewport: where it opens (saved position or
 * first unread), stick-to-bottom, top-of-list pagination, and the
 * scroll-and-flash for a `?m=` / search jump. Restore and pagination are the
 * shared `src/hooks/chat/` hooks the phone shell uses too.
 */
export function useChannelViewport({
  groupId, relay, myPubkey, messages, pendingMessageId, onConsumePendingMessageId, lastGame,
}: {
  lastGame?: string;
  groupId: string;
  relay: string;
  myPubkey: string | null;
  messages: ReadonlyArray<JsMessage>;
  pendingMessageId: string | null;
  onConsumePendingMessageId: () => void;
}) {
  const readCursorMs = useReadStateStore((s) => s.groupCursors[relayChannelKey(relay, groupId)]);
  const seen = useReadStateStore(s => s.channelReads[relayChannelKey(relay, groupId)]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollKey = useMemo(() => channelScrollPositionKey(relay, groupId), [relay, groupId]);
  const initialAnchor = useMemo(
    () => channelInitialAnchorFromCursor(messages, readCursorMs, myPubkey, seen),
    [messages, myPubkey, readCursorMs, seen],
  );
  const initialAnchorMessageId = initialAnchor.kind === 'message' ? initialAnchor.messageId : null;
  const getInitialAnchorElement = useCallback(() => {
    if (!initialAnchorMessageId) return null;
    const scroller = scrollRef.current;
    if (!scroller) return null;
    return scroller.querySelector<HTMLElement>(`[data-msg-id="${CSS.escape(initialAnchorMessageId)}"]`);
  }, [initialAnchorMessageId]);

  // "Stick to bottom", auto-scroll on new messages only when the user is
  // already near the bottom. Reading mid-history without being yanked down
  // by every incoming message is a basic chat-UX expectation; the previous
  // unconditional `scrollTop = scrollHeight` broke that, and combined with
  // the now-removed messagesVisible unmount it also re-rendered users to
  // the top of the channel on AUTH flicker.
  const stickToBottomRef = useRef(true);
  const setNearBottom = useCallback((near: boolean) => {
    stickToBottomRef.current = near;
    const cur = useChatStore.getState().isNearBottom;
    if (cur !== near) useChatStore.setState({ isNearBottom: near });
  }, []);
  const retryRestore = useChannelScrollPosition({
    scrollKey,
    scrollRef,
    itemCount: messages.length || Number(!!lastGame),
    disabled: !!pendingMessageId,
    initialAnchorKey: initialAnchorMessageId,
    getInitialAnchorElement,
    nearBottomPx: 100,
    onNearBottomChange: setNearBottom,
  });
  const { loadEarlier, loading: loadingEarlier, reachedStart } = useLoadEarlier(groupId);
  // Top-of-list pagination + scroll anchoring live in the shared hook so the
  // desktop and phone shells behave identically. See useHistoryPagination for
  // why the trigger prefetches well before the very top.
  const { atTop: nearHistoryTop } = useHistoryPagination({
    scrollRef,
    itemCount: messages.length,
    loadEarlier,
    loading: loadingEarlier,
    reachedStart,
    sessionKey: scrollKey,
  });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
      setNearBottom(dist < 100);
    };
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [setNearBottom]);
  // Finishing a lookup or prepending older history is not a new message.
  // Keep the reader's exact offset even inside the near-bottom band.
  const latest = messages.at(-1)?.id;
  const previousLatest = useRef({ latest, lastGame });
  useEffect(() => {
    const previous = previousLatest.current;
    const changed = latest !== previous.latest || (lastGame && lastGame !== previous.lastGame);
    previousLatest.current = { latest, lastGame };
    if (!changed || pendingMessageId || !stickToBottomRef.current) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [latest, lastGame, pendingMessageId]);

  useMessageJump({
    root: scrollRef, target: pendingMessageId, messages, relay, groupId, scrollKey, nearBottomPx: 100,
    consume: landed => {
      if (landed) setNearBottom(false);
      else retryRestore();
      const url = new URL(window.location.href);
      url.searchParams.delete('m');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      onConsumePendingMessageId();
    },
  });

  return { scrollRef, loadingEarlier, reachedStart, nearHistoryTop };
}
