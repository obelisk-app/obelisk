'use client';

import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { useMessageJump } from '@/hooks/chat/timeline/useMessageJump';
import { useChannelReplyDraft } from '@/hooks/chat/composer/useConversationDraft';
import type { ComposerHandle } from '@/types/chat/composer';

import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import { nostrActions, useLoadEarlier, type JsMessage } from '@/services/nostr-bridge';
import { useReadStateStore } from '@/store/read-state';
import { useChatStore } from '@/store/chat';
import { channelScrollPositionKey } from '@/utils/chat/timeline/channel-scroll-position';
import { channelInitialAnchorFromCursor } from '@/utils/chat/timeline/channel-scroll-anchor';
import { useChannelScrollPosition } from '@/hooks/chat/timeline/useChannelScrollPosition';
import { useHistoryPagination } from '@/hooks/chat/timeline/useHistoryPagination';

/**
 * Focused fetch of kind 39000 for this groupId, guarantees the channel
 * metadata is fetched even if the global stream missed it. The mobile
 * chat header reads `group.name` for the title; without this fetch the
 * user can stare at the channel id slice forever on a slow / silently-
 * filtering relay.
 */
export function useEnsureGroupMetadata(groupId: string, groupKnown: boolean) {
  useEffect(() => {
    if (!groupId) return;
    if (groupKnown) return;
    void nostrActions.fetchGroupMetadata(groupId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);
}

/**
 * The conversation-scoped reply draft, restored on return and set by "Reply" taps from the message-actions sheet, which is
 * mounted at the PhoneShell level and so asks through a window event, the
 * same indirection the quick-react buttons use.
 */
export function useReplyTarget(groupId: string, messages: ReadonlyArray<JsMessage>, composerRef?: RefObject<ComposerHandle | null>) {
  const [replyingTo, setReplyDraft] = useChannelReplyDraft(groupId);
  const setReplyingTo = useCallback((message: JsMessage | null) => {
    setReplyDraft(message);
    if (message) composerRef?.current?.focus();
  }, [setReplyDraft, composerRef]);
  useEffect(() => {
    const handler = (e: Event) => {
      const ev = e as CustomEvent<{ msgId: string }>;
      const target = messages.find((m) => m.id === ev.detail.msgId);
      if (target) setReplyingTo(target);
    };
    window.addEventListener('obelisk-mobile:reply', handler);
    return () => window.removeEventListener('obelisk-mobile:reply', handler);
  }, [messages, setReplyingTo]);
  return { replyingTo, setReplyingTo };
}

/**
 * The phone channel's scroll viewport: where it opens (first unread, not
 * the saved offset), the search-jump flash, stick-to-bottom on new
 * messages, and top-of-list pagination. Restore and pagination are the
 * shared `src/hooks/chat/` hooks the desktop shell uses too.
 */
export function usePhoneChannelViewport({ groupId, relay, myPubkey, messages, lastGame }: {
  lastGame?: string;
  groupId: string;
  relay: string;
  myPubkey: string | null;
  messages: ReadonlyArray<JsMessage>;
}) {
  const readCursorMs = useReadStateStore((s) => s.groupCursors[relayChannelKey(relay, groupId)]);
  const seen = useReadStateStore(s => s.channelReads[relayChannelKey(relay, groupId)]);
  const messagesRef = useRef<HTMLDivElement>(null);
  const scrollKey = useMemo(() => channelScrollPositionKey(relay, groupId), [relay, groupId]);
  const initialAnchor = useMemo(
    () => channelInitialAnchorFromCursor(messages, readCursorMs, myPubkey, seen),
    [messages, myPubkey, readCursorMs, seen],
  );
  const initialAnchorMessageId = initialAnchor.kind === 'message' ? initialAnchor.messageId : null;
  const getInitialAnchorElement = useCallback(() => {
    if (!initialAnchorMessageId) return null;
    const scroller = messagesRef.current;
    if (!scroller) return null;
    return scroller.querySelector<HTMLElement>(`[data-msg-id="${CSS.escape(initialAnchorMessageId)}"]`);
  }, [initialAnchorMessageId]);

  const pendingJump = useChatStore((s) => s.pendingJump);
  const target = pendingJump?.groupId === groupId ? pendingJump.messageId : null;
  const nearBeforeGame = useRef(false);
  const retryRestore = useChannelScrollPosition({
    scrollKey,
    disabled: !!target,
    scrollRef: messagesRef,
    itemCount: messages.length || Number(!!lastGame),
    initialAnchorKey: initialAnchorMessageId,
    getInitialAnchorElement,
    ignoreSavedOnInitialRestore: true,
    nearBottomPx: 200,
    onNearBottomChange: (near) => {
      nearBeforeGame.current = near;
      const cur = useChatStore.getState().isNearBottom;
      if (cur !== near) useChatStore.setState({ isNearBottom: near });
    },
  });

  useMessageJump({
    root: messagesRef, target, messages, relay, groupId, scrollKey, nearBottomPx: 200,
    consume: landed => {
      if (useChatStore.getState().pendingJump !== pendingJump) return;
      if (landed) nearBeforeGame.current = false;
      else retryRestore();
      useChatStore.getState().consumeJump();
    },
  });
  useEffect(() => {
    if (pendingJump?.groupId === groupId && !pendingJump.messageId) useChatStore.getState().consumeJump();
  }, [pendingJump, groupId]);

  // Auto-scroll to bottom when new messages arrive (only if already near).
  const latest = messages.at(-1)?.id;
  const previous = useRef({ latest, lastGame });
  useEffect(() => {
    const before = previous.current;
    previous.current = { latest, lastGame };
    if (latest === before.latest && !lastGame && before.lastGame) return;
    const el = messagesRef.current;
    if (!el) return;
    // Don't yank the view to the bottom while we're trying to land on a
    // searched-for message further up.
    if (pendingJump && pendingJump.groupId === groupId) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 200;
    if (isNearBottom || (lastGame && lastGame !== before.lastGame && nearBeforeGame.current)) {
      const frame = requestAnimationFrame(() => {
        if (!useChatStore.getState().pendingJump) el.scrollTop = el.scrollHeight;
      });
      return () => cancelAnimationFrame(frame);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest, lastGame]);

  // Top-of-list pagination. Live REQ caps at the background limit; older
  // history is paged in as the user approaches the top, with the viewport
  // anchored across the prepend, see useHistoryPagination.
  const { loadEarlier, loading: loadingEarlier, reachedStart } = useLoadEarlier(groupId);
  const { atTop: nearHistoryTop } = useHistoryPagination({
    scrollRef: messagesRef,
    itemCount: messages.length,
    loadEarlier,
    loading: loadingEarlier,
    reachedStart,
    sessionKey: scrollKey,
  });

  return { messagesRef, loadingEarlier, reachedStart, nearHistoryTop };
}
