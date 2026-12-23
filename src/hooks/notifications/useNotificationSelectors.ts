/**
 * React selectors over the two notification streams.
 *
 * Counts are recomputed on read from the card logs + cursors: there is no
 * counter to keep in sync. Mention selectors take the relay explicitly so
 * callers are forced to be honest about the single-relay rule: a mention
 * badge is always "on THIS relay", never an account-wide aggregate.
 */
import { useEffect, useMemo } from 'react';
import {
  isDmNotificationRead,
  isMentionRead,
  useNotificationsStore,
  type DmNotification,
  type MentionNotification,
} from '@/store/notifications';
import { useReadStateStore } from '@/store/read-state';
import { channelPrefKey, isChannelMuted, useChannelPrefsStore } from '@/store/chat/channel-prefs';
import { useDmLock } from '@/services/nostr-bridge';

const EMPTY_MENTIONS: ReadonlyArray<MentionNotification> = [];

/** A rail visit acknowledges the badge, never the underlying inbox cards. */
export function useBackgroundPings(relay: string, active: boolean): number {
  const mentions = useMentionNotifications(relay);
  const cursor = useMentionCursor(relay);
  const visited = useNotificationsStore(s => s.railVisitedAt?.[relay] ?? 0);
  const visit = useNotificationsStore(s => s.visitRail);
  const prefs = useChannelPrefsStore(s => s.prefs);
  useEffect(() => {
    if (active) visit(relay);
  }, [active, relay, visit, mentions]);
  if (active) return 0;
  return mentions.filter(m => !isMentionRead(m, cursor) && m.createdAt > visited && !isChannelMuted(prefs[channelPrefKey(relay, m.channelId)] ?? {})).length;
}

/** Mention cards for `relay`, newest first. */
export function useMentionNotifications(
  relay: string | null | undefined,
): ReadonlyArray<MentionNotification> {
  return useNotificationsStore(s => relay ? (s.mentionsByRelay[relay] ?? EMPTY_MENTIONS) : EMPTY_MENTIONS);
}

/** Read cursor for `relay`'s mentions (0 when the relay is unseen). */
export function useMentionCursor(relay: string | null | undefined): number {
  return useNotificationsStore((s) => (relay ? (s.mentionCursorByRelay[relay] ?? 0) : 0));
}

export function useUnreadMentionCount(relay: string | null | undefined, visible?: ReadonlySet<string>): number {
  const mentions = useMentionNotifications(relay);
  const cursor = useMentionCursor(relay);
  return useMemo(() => {
    let n = 0;
    for (const m of mentions) {
      if ((!visible || visible.has(m.channelId)) && !isMentionRead(m, cursor)) n++;
    }
    return n;
  }, [mentions, cursor, visible]);
}

/**
 * Unread mention/reply cards for one channel on `relay`.
 *
 * This selector only counts cards. Channel rows use channelAttention to
 * reconcile the same records with messages currently loaded in the bridge.
 */
export function useUnreadMentionCardsForChannel(
  relay: string | null | undefined,
  channelId: string | null | undefined,
): number {
  const mentions = useMentionNotifications(relay);
  const cursor = useMentionCursor(relay);
  return useMemo(() => {
    if (!channelId) return 0;
    let n = 0;
    for (const m of mentions) {
      if (m.channelId === channelId && !isMentionRead(m, cursor)) n++;
    }
    return n;
  }, [mentions, cursor, channelId]);
}

/** DM cards, newest first. Relay-agnostic: DMs follow NIP-65. */
export function useDmNotifications(): ReadonlyArray<DmNotification> {
  return useNotificationsStore((s) => s.dmNotifications);
}

/** DM notification cursor: lives in the read-state store (NIP-59 DM scope). */
export function useDmNotificationCursor(): number {
  return useReadStateStore((s) => s.inboxLastReadAt);
}

/**
 * Gift wraps that arrived while DMs are locked, are not in the encrypted
 * store, and are newer than the DM cursor. Their sender is inside the
 * encryption, so the bell shows them as one "N new direct messages" row
 * rather than as cards. Zero once DMs are open: they are cards by then.
 */
export function useLockedDmCount(): number {
  const { unopened } = useDmLock();
  const cursor = useDmNotificationCursor();
  return useMemo(
    () => unopened.filter((at) => at > cursor).length,
    [unopened, cursor],
  );
}

/** Unread DM cards plus the locked "N new" row. */
export function useUnreadDmNotificationCount(): number {
  const dms = useDmNotifications();
  const cursor = useDmNotificationCursor();
  const locked = useLockedDmCount();
  const dmCursors = useReadStateStore((s) => s.dmCursors);
  return useMemo(() => {
    let n = locked;
    for (const d of dms) {
      if (!isDmNotificationRead(d, cursor, dmCursors[d.senderPubkey])) n++;
    }
    return n;
  }, [dms, cursor, locked, dmCursors]);
}

/**
 * Combined bell badge: unread mentions on the active relay + unread DMs.
 * The two streams stay separate everywhere else; this is only for the
 * single glyph that has to represent both.
 */
export function useNotificationBadgeCount(relay: string | null | undefined): number {
  return useUnreadMentionCount(relay) + useUnreadDmNotificationCount();
}
