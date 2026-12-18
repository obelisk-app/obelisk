import { useEffect, useMemo } from 'react';
import { useConfiguredRelays, useGroups, useMessagesByGroup } from '@/services/nostr-bridge';
import { useTotalDMUnread } from '@/hooks/read-state/useUnreadCounts';
import { useLockedDmCount, useMentionNotifications } from '@/hooks/notifications/useNotificationSelectors';
import { effectiveCursor } from '@/services/read-state/selectors';
import { isMentionRead, useNotificationsStore } from '@/store/notifications';
import { useReadStateStore } from '@/store/read-state';
import { channelPrefKey, useChannelPrefsStore } from '@/store/chat/channel-prefs';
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
      for (const card of cards[url] ?? []) if (!isMentionRead(card, after)) total++;
    }
    return total;
  }, [configured, relay, visited, cards, read]);

  const activeUnread = useMemo(() => {
    if (!relay || !ownPubkey) return 0;
    // A reply may be both a persisted notification and a loaded message.
    const ids = new Set<string>();
    for (const card of activeCards) if (!isMentionRead(card, read[relay] ?? 0)) ids.add(card.id);
    for (const { id } of groups) {
      const list = messages[id];
      if (!list?.length || prefs[channelPrefKey(relay, id)]?.unfollowed) continue;
      const cursor = effectiveCursor(cursors[relayChannelKey(relay, id)]);
      for (let i = list.length - 1; i >= 0 && list[i].createdAt * 1000 > cursor; i--) {
        if (list[i].pubkey !== ownPubkey) ids.add(list[i].id);
      }
    }
    return ids.size;
  }, [relay, ownPubkey, groups, messages, cursors, prefs, activeCards, read]);

  const dmBadge = useTotalDMUnread() + useLockedDmCount();
  return { dmBadge, serverBadge: activeUnread + backgroundPings, backgroundPings };
}
