'use client';

import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useMenuFocus } from '@/hooks/common/useMenuFocus';
import { useBridge, useGroups } from '@/services/nostr-bridge';
import { useNotificationsStore } from '@/store/notifications';
import { useReadStateStore } from '@/store/read-state';
import { channelPrefKey, useChannelPrefsStore, isChannelMuted } from '@/store/chat/channel-prefs';
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { useMyPubkey } from '@/hooks/session/useSession';
import { faviconFor } from '@/services/relay/relay-info';
import { useHasAnyHighlights } from '@/hooks/read-state/useChannelHighlights';
import { useBackgroundPings, useUnreadMentionCount } from '@/hooks/notifications/useNotificationSelectors';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import { useTranslations } from 'next-intl';
import { relayShareLink } from '@/utils/relay-url/relay-share-link';
import { useRelayInfo } from '@/hooks/relay/info/useRelayInfo';
import { useCopyToClipboard } from '@/hooks/common/useCopyToClipboard';
import { shortHost } from '@/utils/relay-url/url-host';
import { colorFor, letterFor } from '@/utils/relay-url/relay-tile-style';

/**
 * One relay tile's state: its icon (or letters on an accent), its unread
 * markers, its right-click menu and share link. The menu's switch and remove
 * close the menu, then call through.
 */
export function useRelayTile(
  url: string,
  active: boolean,
  { onClick, onRemove }: { onClick: () => void; onRemove: () => void },
) {
  const t = useTranslations();
  const [menu, setMenu] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useMenuFocus(menu, panelRef, anchor);
  const [iconFailed, setIconFailed] = useState(false);
  // The shared copy flag (2000 ms; this tile used its own 1500 ms timer).
  const { copied, copy } = useCopyToClipboard();
  const myPubkey = useMyPubkey();
  // The bridge only has message data for the currently-active relay, so the
  // highlights signal is meaningful on the active tile only.
  const bridge = useBridge();
  const relay = normalizeRelayUrl(url);
  const groups = useGroups(active);
  const prefs = useChannelPrefsStore(s => s.prefs);
  const visible = useMemo(() => new Set(groups.filter(g => !isChannelMuted(prefs[channelPrefKey(relay, g.id)] ?? {})).map(g => g.id)), [groups, prefs, relay]);
  const hasHighlights = useHasAnyHighlights(myPubkey, visible);
  const activeCards = useUnreadMentionCount(active ? relay : null, visible);
  const showHighlight = active && (hasHighlights || activeCards > 0);
  // Relays you're not on: unread mentions/replies heard by the background
  // relay watch (`background-watch.ts`). The active relay's live in the bell.
  const backgroundUnread = useBackgroundPings(relay, active);
  function markRead() {
    const notifications = useNotificationsStore.getState();
    const ids = new Set((notifications.mentionsByRelay[relay] ?? []).map((card) => card.channelId));
    if (bridge && normalizeRelayUrl(bridge.currentRelayUrl.get()) === relay) {
      for (const group of bridge.groups.get()) ids.add(group.id);
      for (const id of Object.keys(bridge.messagesByGroup.get())) ids.add(id);
    }
    notifications.markMentionsRead(relay);
    useReadStateStore.getState().markAllAsRead([], [...ids].map((id) => relayChannelKey(relay, id)), false);
    setMenu(false);
  }
  // No icon until NIP-11 has answered, then its icon or the favicon guess.
  const { info, loaded } = useRelayInfo(url);
  const iconUrl = loaded ? (info?.icon || faviconFor(url)) : null;

  async function copyShareLink() {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://obelisk.ar';
    const link = relayShareLink(origin, url);
    // A refused clipboard falls back to a prompt the user can copy from.
    if (!(await copy(link))) window.prompt(t('shell.rail.copyPrompt'), link);
  }

  const host = shortHost(url);

  return {
    menu, setMenu, markRead, anchor, panelRef,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
      e.preventDefault();
      setMenu(true);
    },
    initials: letterFor(host),
    accent: colorFor(host),
    openMenu: (e: MouseEvent) => {
      e.preventDefault();
      setMenu(true);
    },
    closeMenu: () => setMenu(false),
    move: (action?: () => void) => {
      setMenu(false);
      action?.();
    },
    switchTo: () => {
      setMenu(false);
      onClick();
    },
    remove: () => {
      setMenu(false);
      onRemove();
    },
    copied: copied !== null, copyShareLink,
    showHighlight, backgroundUnread,
    /** The icon to draw, or `null` for the letter tile. */
    icon: iconUrl && !iconFailed ? iconUrl : null,
    onIconError: () => setIconFailed(true),
  };
}
