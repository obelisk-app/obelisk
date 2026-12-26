'use client';

/**
 * Mention and reply highlights for channels: one channel, one channel from
 * the already-loaded map, or "any channel at all". The computation is pure
 * and lives in `src/services/read-state/selectors.ts`.
 */
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useNotificationsStore } from '@/store/notifications';
import { useCurrentRelayUrl, useMessages, useMessagesByGroup } from '@/services/nostr-bridge';
import { useReadStateStore } from '@/store/read-state';
import { useGroupSync } from '@/store/read-state/group-sync';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import {
  channelAttention,
  effectiveCursor,
} from '@/services/read-state/selectors';
import { useMentionCursor, useMentionNotifications } from '@/hooks/notifications/useNotificationSelectors';
import type { JsMessage } from '@/services/nostr-bridge';
import { useCachedGroupMessages } from './useCachedGroupMessages';

export function useChannelHasMention(
  groupId: string | null | undefined,
  ownPubkey: string | null,
): boolean {
  return useChannelHighlights(groupId, ownPubkey).eventIds.length > 0;
}

function useAttention(groupId: string | null | undefined, owner: string | null, messages?: readonly JsMessage[]) {
  const relay = useCurrentRelayUrl();
  const key = relay && groupId ? relayChannelKey(relay, groupId) : '';
  const stored = useReadStateStore(s => s.groupCursors[key]);
  const seen = useReadStateStore(s => s.channelReads[key]);
  // A card arriving in a busy channel should not wake every sidebar row.
  const cards = useNotificationsStore(useShallow(s =>
    relay ? s.mentionsByRelay[relay]?.filter(card => card.channelId === groupId) ?? [] : []));
  const cursor = Math.max(useMentionCursor(relay), useReadStateStore(s => s.channelMarkedAt[key] ?? 0));
  const counts = useMemo(() => channelAttention(messages ?? [], groupId ?? '', owner, effectiveCursor(stored), seen, cards, cursor),
    [messages, groupId, owner, stored, seen, cards, cursor]);
  const pendingCount = useGroupSync(s => counts.mentionsOrReplies > 0 && s.awaitingInitialReads
    && s.owner === owner && s.relay === normalizeRelayUrl(relay ?? ''));
  return useMemo(() => ({ ...counts, pendingCount }), [counts, pendingCount]);
}

export function useChannelHighlights(
  groupId: string | null | undefined,
  ownPubkey: string | null,
) {
  const messages = useMessages(groupId ?? null);
  return useAttention(groupId, ownPubkey, messages);
}

/**
 * Highlight selector for channel lists. Unlike {@link useChannelHighlights},
 * this reads the already-loaded messages map and does not open a per-channel
 * message subscription. Channel menus can render dozens of rows; subscribing
 * each row would turn one menu paint into a relay REQ burst.
 *
 * Each row reads only its own channel (`useCachedGroupMessages`), so a new
 * message re-renders the row it belongs to and no other.
 */
export function useCachedChannelHighlights(
  groupId: string | null | undefined,
  ownPubkey: string | null,
) {
  const messages = useCachedGroupMessages(groupId);
  return useAttention(groupId, ownPubkey, messages);
}

/**
 * `true` when ANY currently-loaded channel has unread mentions or replies.
 * Used by the ServerRail to overlay an `@`-icon on the active relay tile.
 *
 * The tile checks cards outside loaded history and inactive relays separately.
 */
export function useHasAnyHighlights(ownPubkey: string | null, visible?: ReadonlySet<string>): boolean {
  const relay = useCurrentRelayUrl();
  const byGroup = useMessagesByGroup();
  const cursors = useReadStateStore((s) => s.groupCursors);
  const reads = useReadStateStore(s => s.channelReads);
  const marked = useReadStateStore(s => s.channelMarkedAt);
  const cards = useMentionNotifications(relay);
  const cursor = useMentionCursor(relay);
  return useMemo(() => {
    for (const groupId of Object.keys(byGroup)) {
      if (visible && !visible.has(groupId)) continue;
      const list = byGroup[groupId];
      if (!list || list.length === 0) continue;
      const key = relay ? relayChannelKey(relay, groupId) : '';
      if (channelAttention(list, groupId, ownPubkey, effectiveCursor(cursors[key]), reads[key], cards, Math.max(cursor, marked[key] ?? 0)).mentionsOrReplies) return true;
    }
    return false;
  }, [byGroup, cursors, ownPubkey, relay, visible, reads, cards, cursor, marked]);
}
