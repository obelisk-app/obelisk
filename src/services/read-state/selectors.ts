/**
 * Derived read-state selectors (the React side is `src/hooks/read-state/`).
 *
 * Counts are pure functions over the bridge's `dmsByPeer` / `messagesByGroup`
 * stores filtered by the persisted cursor in `useReadStateStore`. There is
 * no separate counter to keep in sync. The channel badges reconcile
 * the visible row receipts and notification cards with that cursor.
 *
 * Cursors are stored in unix **milliseconds**; relay messages carry
 * `createdAt` in unix **seconds**. The comparison is `msg.createdAt * 1000`.
 *
 * Bootstrap fallback: when no cursor exists for a key (first paint after
 * deploy, or a peer the user has never opened), the effective cursor is
 * `Date.now() - 24h`. This matches the legacy 24h heuristic the user lived
 * with for years and converges to a real cursor as soon as they open the
 * thread for the first time.
 */
import type { JsDirectMessage, JsMessage } from '@/services/nostr-bridge';
import { buildAuthorIndex, isReplyToMe } from './replies';
import { EMPTY_HIGHLIGHTS } from '@/constants/read-state/selectors';
import { channelReadTest, type ChannelSeen } from '@/utils/chat/channel/channel-reads';
import { isMentionRead, type MentionNotification } from '@/store/notifications';

const FALLBACK_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The stored cursor, or the 24h bootstrap window when there is none yet. */
export function effectiveCursor(stored: number | undefined): number {
  if (stored && stored > 0) return stored;
  return Date.now() - FALLBACK_WINDOW_MS;
}

/**
 * Count incoming DMs from `peer` newer than the read cursor. Outgoing
 * messages don't count (you wrote them, so they're "read" by definition).
 *
 * Walks the list from the end and breaks once it hits the cursor; bridge
 * stores `dmsByPeer[peer]` sorted ascending by `createdAt`.
 */
export function countDMUnread(
  messages: ReadonlyArray<JsDirectMessage>,
  cursor: number,
): number {
  let n = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.createdAt * 1000 <= cursor) break;
    if (!m.outgoing) n++;
  }
  return n;
}

/**
 * Channel unread count. Skips own messages (you wrote them).
 */
export function countChannelUnread(
  messages: ReadonlyArray<JsMessage>,
  cursor: number,
  ownPubkey: string | null,
  seen?: ChannelSeen,
): number {
  let n = 0;
  const read = channelReadTest(cursor, seen);
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.createdAt * 1000 < cursor) break;
    if (read(m)) continue;
    if (ownPubkey && m.pubkey === ownPubkey) continue;
    n++;
  }
  return n;
}

/**
 * `true` if any unread message in the channel mentions `ownPubkey`. Reads
 * the precomputed `mentions` field that the bridge stamps at ingest from
 * `extractMentionPubkeysFromMessage(content, tags)`: content tokens AND
 * `#p` tags both count.
 */
export function channelHasMention(
  messages: ReadonlyArray<JsMessage>,
  cursor: number,
  ownPubkey: string | null,
): boolean {
  if (!ownPubkey) return false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.createdAt * 1000 <= cursor) break;
    if (m.pubkey === ownPubkey) continue;
    if (m.mentions.includes(ownPubkey)) return true;
  }
  return false;
}

/**
 * Highlights for a single channel: total unread, plus the subsets that are
 * mentions or replies-to-me, plus the ordered event ids the
 * `MentionNavigator` walks with `↑↓`. All four values are pure functions
 * of the messages list and the cursor, recomputed on render.
 *
 * `eventIds` is oldest→newest and contains only mention OR reply events
 * (deduped). Replies are detected via NIP-10 strict reply marker resolved
 * against the channel's local message list (parent must be known).
 */
export interface ChannelHighlights {
  readonly unread: number;
  readonly mentions: number;
  readonly replies: number;
  readonly eventIds: ReadonlyArray<string>;
}

export function computeChannelHighlights(
  messages: ReadonlyArray<JsMessage>,
  cursor: number,
  ownPubkey: string | null,
  seen?: ChannelSeen,
): ChannelHighlights {
  if (messages.length === 0) return EMPTY_HIGHLIGHTS;
  const { unread, mentionsOrReplies, mentions, replies, eventIds } = channelAttention(messages, '', ownPubkey, cursor, seen, [], cursor);
  return { unread: unread + mentionsOrReplies, mentions, replies, eventIds };
}

/** A card is authoritative for its own event, even outside loaded history.
 * The two channel pills have disjoint counts. Navigation only targets rows
 * available to scroll to. */
export function channelAttention(messages: readonly JsMessage[], group: string, owner: string | null,
  cursor: number, seen: ChannelSeen | undefined, cards: readonly MentionNotification[], mentionCursor: number) {
  const cardIds = new Set<string>();
  const pending = new Set<string>();
  for (const card of cards) {
    if (card.channelId !== group || card.senderPubkey === owner) continue;
    cardIds.add(card.id);
    if (!isMentionRead(card, mentionCursor) && seen?.[card.id] !== card.createdAt && seen?.[card.id] !== 1) pending.add(card.id);
  }
  const ordinary = new Set<string>();
  const targets = new Set<string>();
  const read = channelReadTest(cursor, seen);
  let authorById: ReturnType<typeof buildAuthorIndex> | undefined;
  let mentions = 0;
  let replies = 0;
  for (const m of messages) {
    if (m.pubkey === owner || targets.has(m.id)) continue;
    const card = cardIds.has(m.id);
    if (card && !pending.has(m.id)) continue;
    const mentioned = !!owner && m.mentions.includes(owner);
    const replied = !!m.replyToId && isReplyToMe(m, authorById ??= buildAuthorIndex(messages), owner);
    if (!card && !mentioned && !replied) { if (!read(m)) ordinary.add(m.id); continue; }
    if (seen?.[m.id] === m.createdAt * 1000 || seen?.[m.id] === 1) continue;
    // Clearing the bell removes the cards. Its cursor must still cover the
    // matching highlights if their messages remain in the timeline.
    if (m.createdAt * 1000 <= mentionCursor) continue;
    if (mentioned) mentions++;
    if (replied) replies++;
    pending.add(m.id);
    targets.add(m.id);
  }
  return { unread: ordinary.size, mentions, replies, mentionsOrReplies: pending.size, eventIds: [...targets] };
}

// Notification counts live in `src/hooks/notifications/useNotificationSelectors.ts`
// since the single mixed inbox was split into independent DM and mention
// streams. See `useNotificationBadgeCount` / `useUnreadMentionCount` /
// `useUnreadDmNotificationCount` there.
