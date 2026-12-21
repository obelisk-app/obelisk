import { useChatStore } from '@/store/chat';
import { useState } from 'react';
import { useBridge, useCurrentRelayUrl, type JsGroup } from '@/services/nostr-bridge';
import type { MentionNotification } from '@/store/notifications';
import {
  useDmNotifications,
  useLockedDmCount,
  useMentionNotifications,
  useUnreadDmNotificationCount,
  useUnreadMentionCount,
} from '@/hooks/notifications/useNotificationSelectors';
import { markInboxStreamRead, type InboxStream } from '@/services/shell/mobile/inbox-read';
import { useInboxActivity } from '@/hooks/notifications/useInboxActivity';
import { useHistoryDismiss } from '@/hooks/common/useHistoryDismiss';

/**
 * The phone inbox: the mentions on the active relay and the DM pings, one
 * tab each with its unread count, the locked-DM row, and "mark all read"
 * for the visible stream. Bridge stores are read at click time so the
 * screen does not re-render on every message arrival.
 */
export function useInboxScreen(_selectGroup: (groupId: string, kind: JsGroup['kind']) => void) {
  const relay = useCurrentRelayUrl();
  const mentions = useMentionNotifications(relay);
  const dmNotifications = useDmNotifications();
  const lockedDms = useLockedDmCount();
  const bridge = useBridge();
  const [tab, setTab] = useState<InboxStream | 'social' | 'mine'>('mentions');
  const { activity, target, depth, setTarget, openSocial } = useInboxActivity();
  const closeTarget = useHistoryDismiss(depth, () => setTarget());
  return {
    target, setTarget, closeTarget, activity, scroll: activity.scroll, openSocial,
    tab,
    setTab,
    mentions,
    dmNotifications,
    lockedDms,
    unreadMentions: useUnreadMentionCount(relay),
    unreadDms: useUnreadDmNotificationCount(),
    isEmpty: tab === 'mentions' ? mentions.length === 0 : dmNotifications.length === 0 && lockedDms === 0,
    markAllRead: () => tab === 'mine' ? undefined : tab === 'social' ? activity.mark(activity.items.map(i => i.event.id)) : markInboxStreamRead(tab, {
      relay,
      groupIds: bridge ? Object.keys(bridge.messagesByGroup.get()) : [],
      peers: bridge ? Object.keys(bridge.dmsByPeer.get()) : [],
    }),
    jumpToMention: (m: MentionNotification) => useChatStore.getState().requestMentionJump(m),
  };
}
