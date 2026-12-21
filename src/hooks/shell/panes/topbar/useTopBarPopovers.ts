'use client';

import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { useEffect, useState } from 'react';
import { useBridge } from '@/services/nostr-bridge';
import { useReadStateStore } from '@/store/read-state';
import { useNotificationsStore } from '@/store/notifications';
import {
  useDmNotifications,
  useMentionCursor,
  useMentionNotifications,
  useNotificationBadgeCount,
  useUnreadDmNotificationCount,
  useLockedDmCount,
  useUnreadMentionCount,
} from '@/hooks/notifications/useNotificationSelectors';
import { inboxTabs, type NotifTab } from '@/utils/shell/panes/topbar/inbox-tabs';
import { useInboxActivity } from '@/hooks/notifications/useInboxActivity';

/**
 * Close a popover on a click outside it (or its trigger) and on Escape.
 * `popoverAttr` / `triggerAttr` are the data attributes that mark the two.
 */
export function useDismissOnOutside(
  open: boolean,
  /** Stable (a state setter); called with `false`. */
  setOpen: (open: boolean) => void,
  popoverAttr: string,
  triggerAttr: string,
) {
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest(`[${popoverAttr}]`) || t.closest(`[${triggerAttr}]`)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open, setOpen, popoverAttr, triggerAttr]);
}

export type { NotifTab };

/**
 * The bell's independent streams, see `src/store/notifications/index.ts`.
 * Mentions are scoped to the relay this top bar represents; DMs are
 * account-wide.
 */
export function useInboxStreams(relay: string) {
  const [notifTab, selectTab] = useState<NotifTab>('mentions');
  const { activity, target, setTarget, openSocial, resetTarget } = useInboxActivity();
  const setNotifTab = (tab: NotifTab) => { resetTarget(); selectTab(tab); };
  const mentions = useMentionNotifications(relay);
  const mentionCursor = useMentionCursor(relay);
  const dmNotifications = useDmNotifications();
  const dmCursors = useReadStateStore((s) => s.dmCursors);
  const dmCursor = useReadStateStore((s) => s.inboxLastReadAt);
  const unreadMentions = useUnreadMentionCount(relay);
  const unreadDms = useUnreadDmNotificationCount();
  const lockedDms = useLockedDmCount();
  const unreadInboxCount = useNotificationBadgeCount(relay) + activity.unread;
  const markMentionsRead = useNotificationsStore((s) => s.markMentionsRead);
  const clearMentions = useNotificationsStore((s) => s.clearMentions);
  const clearDmNotifications = useNotificationsStore((s) => s.clearDmNotifications);
  const markAllAsRead = useReadStateStore((s) => s.markAllAsRead);
  const bridge = useBridge();

  // Marking read is per-stream: dismissing mentions must not silence DMs.
  // The mentions side also advances the channel cursors for this relay so
  // the sidebar unread dots agree with the bell; the DM side advances the
  // per-peer cursors for the same reason. Bridge stores are read
  // imperatively at click time to keep this top bar from re-rendering on
  // every message arrival.
  const handleMarkRead = () => {
    if (notifTab === 'mine') return;
    if (notifTab === 'social') return activity.mark(activity.items.map(item => item.event.id));
    if (notifTab === 'mentions') {
      markMentionsRead(relay);
      markAllAsRead([], bridge ? Object.keys(bridge.messagesByGroup.get()).map((id) => relayChannelKey(relay, id)) : [], false);
    } else {
      markAllAsRead(bridge ? Object.keys(bridge.dmsByPeer.get()) : [], []);
    }
  };
  const handleClear = () => {
    if (notifTab === 'mentions') clearMentions(relay);
    else if (notifTab === 'dms') clearDmNotifications();
  };

  return {
    notifTab, setNotifTab, activity, target, setTarget, openSocial,
    mentions, mentionCursor, dmNotifications, dmCursor, dmCursors,
    unreadMentions, unreadDms, unreadInboxCount, lockedDms,
    tabs: inboxTabs(unreadMentions, unreadDms, activity.unread),
    tabItems: notifTab === 'mentions' ? mentions : notifTab === 'dms' ? dmNotifications : notifTab === 'social' ? activity.items : [],
    /** The open tab has something to list: cards, or the locked DMs row. */
    tabHasItems: notifTab === 'social' ? !!activity.items.length : notifTab === 'mine' ? false : notifTab === 'mentions' ? mentions.length > 0 : dmNotifications.length > 0 || lockedDms > 0,
    tabUnread: notifTab === 'social' ? activity.unread : notifTab === 'mine' ? 0 : notifTab === 'mentions' ? unreadMentions : unreadDms,
    handleMarkRead,
    handleClear,
  };
}

export type InboxStreams = ReturnType<typeof useInboxStreams>;
