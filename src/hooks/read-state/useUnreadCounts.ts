'use client';

/**
 * Unread counts for DMs and channels, recomputed on read from the bridge's
 * message stores and the persisted cursors. The counting itself is pure and
 * lives in `src/services/read-state/selectors.ts`.
 */
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { useMemo } from 'react';
import { useDirectMessages, useCurrentRelayUrl, useMessages, useMessagesByGroup } from '@/services/nostr-bridge';
import { useReadStateStore } from '@/store/read-state';
import { useModerationStore } from '@/store/moderation';
import { countChannelUnread, countDMUnread, effectiveCursor } from '@/services/read-state/selectors';

export function useDMUnreadCount(peer: string | null | undefined): number {
  const dms = useDirectMessages();
  const stored = useReadStateStore((s) => (peer ? s.dmCursors[peer] : undefined));
  const quiet = useModerationStore(s => !!peer && (s.isMuted(peer) || s.isBlocked(peer)));
  return useMemo(() => {
    if (!peer || quiet) return 0;
    const list = dms[peer];
    if (!list || list.length === 0) return 0;
    return countDMUnread(list, effectiveCursor(stored));
  }, [peer, dms, stored, quiet]);
}

/** A single conversation counts once in Unread, and by incoming message in the badge. */
export function useUnreadDMs() {
  const dms = useDirectMessages();
  const cursors = useReadStateStore((s) => s.dmCursors);
  const muted = useModerationStore(s => s.mutedPubkeys);
  const blocked = useModerationStore(s => s.blockedPubkeys);
  return useMemo(() => {
    const quiet = new Set([...muted, ...blocked]);
    const peers = new Set<string>();
    let total = 0;
    for (const peer of Object.keys(dms)) {
      const list = dms[peer];
      if (!list?.length || quiet.has(peer)) continue;
      const count = countDMUnread(list, effectiveCursor(cursors[peer]));
      if (count) peers.add(peer);
      total += count;
    }
    return { peers, total };
  }, [dms, cursors, muted, blocked]);
}

export function useTotalDMUnread(): number {
  return useUnreadDMs().total;
}

export function useChannelUnreadCount(
  groupId: string | null | undefined,
  ownPubkey: string | null,
): number {
  const relay = useCurrentRelayUrl();
  const messages = useMessages(groupId ?? null);
  const seen = useReadStateStore(s => relay && groupId ? s.channelReads[relayChannelKey(relay, groupId)] : undefined);
  const stored = useReadStateStore((s) =>
    relay && groupId ? s.groupCursors[relayChannelKey(relay, groupId)] : undefined,
  );
  return useMemo(() => {
    if (!groupId || !messages || messages.length === 0) return 0;
    return countChannelUnread(messages, effectiveCursor(stored), ownPubkey, seen);
  }, [groupId, messages, stored, ownPubkey, seen]);
}

/**
 * Sum of `useChannelUnreadCount` across every channel the bridge has
 * messages for. Subscribes to `messagesByGroup` so it re-evaluates when
 * any channel's message list changes.
 */
export function useTotalChannelUnread(ownPubkey: string | null): number {
  const relay = useCurrentRelayUrl();
  const byGroup = useMessagesByGroup();
  const cursors = useReadStateStore((s) => s.groupCursors);
  const seen = useReadStateStore(s => s.channelReads);
  return useMemo(() => {
    let total = 0;
    for (const groupId of Object.keys(byGroup)) {
      const list = byGroup[groupId];
      if (!list || list.length === 0) continue;
      const key = relay ? relayChannelKey(relay, groupId) : '';
      total += countChannelUnread(list, effectiveCursor(cursors[key]), ownPubkey, seen[key]);
    }
    return total;
  }, [byGroup, cursors, ownPubkey, relay, seen]);
}
