import { useEffect, useMemo } from 'react';
import { useConfiguredRelays, useGroups, useMessagesByGroup } from '@/services/nostr-bridge';
import { useTotalDMUnread } from '@/hooks/read-state/useUnreadCounts';
import { useLockedDmCount, useMentionNotifications } from '@/hooks/notifications/useNotificationSelectors';
import { channelAttention, effectiveCursor } from '@/services/read-state/selectors';
import { isMentionRead, useNotificationsStore } from '@/store/notifications';
import { useReadStateStore } from '@/store/read-state';
import { channelPrefKey, useChannelPrefsStore, isChannelMuted } from '@/store/chat/channel-prefs';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';

/** Count cached events only. Switching servers acknowledges background pings,
 * but the corresponding cards stay unread until seen or explicitly cleared. */
export function useMobileBadges(current: string | null, ownPubkey: string | null) {
  const relay = current ? normalizeRelayUrl(current) : null;
  const configured = useConfiguredRelays();
  const groups = useGroups();
  const messages = useMessagesByGroup();
  const cursors = useReadStateStore(s => s.groupCursors);
  const seen = useReadStateStore(s => s.channelReads);
  const marked = useReadStateStore(s => s.channelMarkedAt);
  const prefs = useChannelPrefsStore(s => s.prefs);
  const cards = useNotificationsStore(s => s.mentionsByRelay);
  const read = useNotificationsStore(s => s.mentionCursorByRelay);
  const visited = useNotificationsStore(s => s.railVisitedAt);
  const visit = useNotificationsStore(s => s.visitRail);
  const activeCards = useMentionNotifications(relay);
  useEffect(() => {
    if (relay && ownPubkey) visit(relay);
  }, [visit, relay, ownPubkey, activeCards]);

  const backgroundPings = useMemo(() => {
    let total = 0;
    for (const url of new Set(configured.map(normalizeRelayUrl))) {
      if (url === relay) continue;
      const after = Math.max(visited?.[url] ?? 0, read[url] ?? 0);
      for (const card of cards[url] ?? []) {
        if (!isMentionRead(card, after) && !isChannelMuted(prefs[channelPrefKey(url, card.channelId)] ?? {})) total++;
      }
    }
    return total;
  }, [configured, relay, visited, cards, read, prefs]);

  const activeUnread = useMemo(() => {
    if (!relay || !ownPubkey) return 0;
    const channels = new Set(groups.map(g => g.id));
    for (const card of activeCards) channels.add(card.channelId);
    let total = 0;
    for (const id of channels) {
      const pref = prefs[channelPrefKey(relay, id)];
      if (isChannelMuted(pref ?? {})) continue;
      const key = relayChannelKey(relay, id);
      const counts = channelAttention(messages[id] ?? [], id, ownPubkey, effectiveCursor(cursors[key]), seen[key], activeCards, Math.max(read[relay] ?? 0, marked[key] ?? 0));
      total += counts.mentionsOrReplies + (pref?.unfollowed ? 0 : counts.unread);
    }
    return total;
  }, [relay, ownPubkey, groups, messages, cursors, seen, prefs, activeCards, read, marked]);

  const dmBadge = useTotalDMUnread() + useLockedDmCount();
  return { dmBadge, serverBadge: activeUnread + backgroundPings, backgroundPings };
}
