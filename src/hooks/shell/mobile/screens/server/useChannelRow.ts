import { useEffect, useMemo, useRef, useState, type MouseEvent, type TouchEvent } from 'react';
import { useAdmins, useCurrentRelayUrl, type JsGroup } from '@/services/nostr-bridge';
import { useChannelRights } from '@/hooks/chat/channel/useChannelRights';
import { useMyPubkey } from '@/hooks/session/useSession';
import { isChannelMuted, useChannelPref } from '@/store/chat/channel-prefs';
import { useUnreadMentionCardsForChannel } from '@/hooks/notifications/useNotificationSelectors';
import { useCachedChannelHighlights } from '@/hooks/read-state/useChannelHighlights';
import { rowAttention } from '@/utils/shell/mobile/channel-row';

/** A touch held this long opens the channel menu. */
const LONG_PRESS_MS = 500;

/**
 * Long-press (or right-click) a channel row for the channel menu: mark read,
 * follow, mute, notification level, copy link. The tap that ends a long
 * press does not also open the channel or join a call.
 */
export function useChannelRow(group: JsGroup, subchannel?: boolean) {
  const relay = useCurrentRelayUrl();
  const pref = useChannelPref(relay, group.id);
  const myPubkey = useMyPubkey();
  const highlights = useCachedChannelHighlights(group.id, myPubkey);
  const mentionCards = useUnreadMentionCardsForChannel(relay, group.id);
  // Identity changes even on a round trip to a relay with the same channel id.
  const scope = useMemo(() => ({ relay, id: group.id, myPubkey }), [relay, group.id, myPubkey]);
  const [menu, setMenu] = useState<typeof scope | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressFired = useRef(false);
  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  useEffect(() => () => { cancelPress(); pressFired.current = false; }, [scope]);
  return {
    hasMenu: !!relay,
    target: {
      relay,
      channelId: group.id,
      name: group.name ?? group.id.slice(0, 8),
      canFollow: !!subchannel || !!pref.unfollowed,
      hasUnread: highlights.unread > 0 || mentionCards > 0,
    },
    menuOpen: menu === scope,
    closeMenu: () => { pressFired.current = false; setMenu(null); },
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      if (pressTimer.current) pressFired.current = true;
      cancelPress();
      setMenu(scope);
    },
    onTouchStart: () => {
      pressFired.current = false;
      cancelPress();
      pressTimer.current = setTimeout(() => {
        pressFired.current = true;
        setMenu(scope);
      }, LONG_PRESS_MS);
    },
    // Chromium can retarget the release click to the sheet now under the finger.
    onTouchEnd: (e: TouchEvent) => {
      if (pressFired.current && e.cancelable) e.preventDefault();
      cancelPress();
    },
    cancelPress,
    /** The long press already opened the menu; don't also navigate. */
    onClickCapture: (e: MouseEvent) => {
      if (!pressFired.current) return;
      e.stopPropagation();
      e.preventDefault();
      pressFired.current = false;
    },
  };
}

/** Only the open menu subscribes to channel roles and relay policy. */
export function useChannelRowMenu(group: JsGroup) {
  const relay = useCurrentRelayUrl();
  const me = useMyPubkey();
  const admins = useAdmins(group.id);
  const rights = useChannelRights(group, relay, me);
  const admin = !!me && admins.includes(me);
  const allowed = !!me && !rights.banned.includes(me) && (admin || rights.canEdit);
  const [editing, setEditing] = useState(false);
  return { rights, admin, editing: editing && allowed, edit: allowed ? () => setEditing(true) : undefined };
}

/** One channel row's look: its name, whether it is muted or quiet, and its counts. */
export function useChannelRowBody(group: JsGroup) {
  const myPubkey = useMyPubkey();
  const relay = useCurrentRelayUrl();
  const highlights = useCachedChannelHighlights(group.id, myPubkey);
  const pref = useChannelPref(relay, group.id);
  const mentionCards = useUnreadMentionCardsForChannel(relay, group.id);
  const muted = isChannelMuted(pref);
  return {
    name: group.name ?? group.id.slice(0, 8),
    muted,
    // Unfollowed or muted: its traffic stops asking for attention.
    quietStyle: pref.unfollowed || muted ? { opacity: 0.55 } : undefined,
    ...rowAttention(highlights, mentionCards, pref.unfollowed),
  };
}
