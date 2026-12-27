/**
 * Notification log: two independent streams, never mixed.
 *
 *   • **Mentions** (group scope): an explicit `@you`, or a reply to one of
 *     your messages, in a NIP-29 channel. Scoped per relay. Scanned on the
 *     active relay by the bridge, and on the last few relays the user used
 *     by the background watcher (`src/services/nostr-bridge/relay/background-watch.ts`),
 *     which listens only for events that tag you.
 *   • **DMs** (account scope): incoming NIP-04 messages. DMs follow the
 *     user across relays via NIP-65, so this stream is relay-agnostic.
 *
 * Each stream owns its own read cursor. Reading your DMs must not mark
 * channel mentions read, and vice versa: that conflation was the whole
 * reason the old single `inboxEvents` + `inboxLastReadAt` pair was wrong.
 *
 * | Stream   | Log                  | Cursor                              | Synced via                      |
 * |----------|----------------------|-------------------------------------|---------------------------------|
 * | mentions | `mentionsByRelay`    | `mentionCursorByRelay[relay]`       | NIP-59 groups-scope wrap        |
 * | DMs      | `dmNotifications`    | `useReadStateStore.inboxLastReadAt` | NIP-59 DM-scope wrap (existing) |
 *
 * The DM cursor deliberately stays in the read-state store: it already
 * rides in the DM-scope gift wrap published to the NIP-65 read+write
 * union, so multi-device convergence keeps working untouched. This store
 * owns the card logs and the per-relay mention cursors only: one source
 * of truth per value.
 *
 * Ordinary channel traffic is NOT a notification. Only `@you` and replies
 * to your own messages ping.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { quotaSafeLocalStorage } from '@/services/common/quota-safe-storage';
import { createEnsureForAccount } from '../common/multi-account';
import { useReadStateStore } from '../read-state';
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { versionedPersist } from '../common/persist-version';
import {
  NOTIFICATIONS_STORE_VERSION,
  NOTIFICATIONS_UPGRADES,
  sanitizeNotificationsPersisted,
} from './notifications-persist';

/** Max mention cards retained per relay. */
export const MENTION_CAP_PER_RELAY = 50;
/** Max DM cards retained account-wide. */
export const DM_NOTIFICATION_CAP = 50;

/** Why a group message pinged: an explicit `@you`, or a reply to your message. */
export type MentionReason = 'mention' | 'reply';

export interface MentionNotification {
  /** NIP-40 deadline in seconds. Temporary cards stay in memory. */
  readonly expiresAt?: number;
  /** The mentioning message's event id, also the dedupe key. */
  readonly id: string;
  /** Normalized relay URL this mention was scanned on. */
  readonly relay: string;
  readonly channelId: string;
  readonly senderPubkey: string;
  readonly preview: string;
  /** Unix **milliseconds**. */
  readonly createdAt: number;
  /**
   * Absent means `'mention'`. Saved cards older than reply tracking are
   * filled in by the version 0 upgrade in `notifications-persist.ts`.
   */
  readonly reason?: MentionReason;
  /**
   * The mentioning message was actually on screen (see `useMentionSeen`).
   * Deliberately NOT inferred from the channel read cursor: that cursor
   * jumps to the newest message the moment a channel opens at the bottom,
   * which cleared mentions the user never laid eyes on.
   */
  readonly seen?: boolean;
}

export interface DmNotification {
  /** The wire event's id (the kind 4's, or the gift wrap's), also the dedupe key. */
  readonly id: string;
  readonly senderPubkey: string;
  /**
   * The start of the message, in memory only: never persisted (the saved
   * card is id, sender and time). Absent while DMs are locked, which the
   * bell shows as "New direct message"; filled from the decrypted message
   * once they are opened (`fillDmPreview`).
   */
  readonly preview?: string;
  /** Unix **milliseconds**. */
  readonly createdAt: number;
}

export interface NotificationsPersisted {
  /** Newest-first mention cards, keyed by normalized relay URL. */
  mentionsByRelay: Record<string, MentionNotification[]>;
  /**
   * Per-relay mention read cursor (unix ms). Zero until dismissed or restored.
   */
  mentionCursorByRelay: Record<string, number>;
  railVisitedAt?: Record<string, number>;
  /** Newest-first DM cards. Cursor lives in the read-state store. */
  dmNotifications: DmNotification[];
}

interface NotificationsActions {
  visitRail: (relay: string) => void;
  /**
   * A first connection is not a read. History queries and sound freshness
   * bound backfill independently of the account's actual read cursor.
   *
   * Idempotent and deliberately non-destructive on repeat connects: a
   * relay whose cursor already exists keeps it, so mentions cached from
   * the last session stay unread until actually read.
   */
  registerRelay: (relay: string) => void;
  /**
   * Append a mention card. Drops anything at/older than the relay cursor.
   * Returns `true` only when a new card was added: the caller's cue to chime.
   */
  pushMention: (n: MentionNotification) => boolean;
  /** Append a DM card. Drops anything at/older than the DM cursor. Returns `true` when added. */
  pushDmNotification: (n: DmNotification) => boolean;
  /** Give card `id` its preview once the message is decrypted. Returns `true` when the card exists. */
  fillDmPreview: (id: string, preview: string) => boolean;
  /** The user actually saw mention `id` on `relay`. */
  markMentionSeen: (relay: string, id: string) => void;
  markMentionsSeen: (relay: string, channel: string, ids: ReadonlySet<string>) => void;
  /** Channel right-click → "Mark as read": every card for that channel. */
  markChannelMentionsSeen: (relay: string, channelId: string) => void;
  /** Mark every mention on `relay` read (cursor := now). */
  markMentionsRead: (relay: string) => void;
  /** Drop `relay`'s mention log and mark it read. */
  clearMentions: (relay: string) => void;
  /** Drop the DM log. Also advances the DM cursor. */
  clearDmNotifications: () => void;
  /** Monotonic merge of a remote mention cursor (NIP-59 groups-scope wrap). */
  applyRemoteMentionCursor: (relay: string, tsMs: number) => void;
  /** Wipe everything (logout chain). */
  reset: () => void;
}

export type NotificationsStore = NotificationsPersisted & NotificationsActions;

export const NOTIFICATIONS_INITIAL: NotificationsPersisted = {
  mentionsByRelay: {},
  mentionCursorByRelay: {},
  railVisitedAt: undefined,
  dmNotifications: [],
};

/** DM cursor accessor: single source of truth lives in the read-state store. */
function dmCursor(): number {
  return useReadStateStore.getState().inboxLastReadAt;
}

export const useNotificationsStore = create<NotificationsStore>()(
  persist(
    (set, get) => ({
      ...NOTIFICATIONS_INITIAL,

      registerRelay: (relay) => {
        const cursors = get().mentionCursorByRelay;
        if (cursors[relay] === undefined) set({ mentionCursorByRelay: { ...cursors, [relay]: 0 } });
      },

      pushMention: (n) => {
        const state = get();
        if (n.createdAt <= (state.mentionCursorByRelay[n.relay] ?? 0)) return false;
        const existing = state.mentionsByRelay[n.relay] ?? [];
        if (existing.some((m) => m.id === n.id)) return false;
        const key = relayChannelKey(n.relay, n.channelId);
        const reads = useReadStateStore.getState();
        const at = reads.channelReads[key]?.[n.id];
        const witnessed = at === 1 || at === n.createdAt || n.createdAt <= (reads.channelMarkedAt[key] ?? 0);
        const next = [witnessed ? { ...n, seen: true } : n, ...existing]
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, MENTION_CAP_PER_RELAY);
        set({ mentionsByRelay: { ...state.mentionsByRelay, [n.relay]: next } });
        return !witnessed && next.some((m) => m.id === n.id);
      },

      pushDmNotification: (n) => {
        const state = get();
        if (n.createdAt <= dmCursor()) return false;
        if (state.dmNotifications.some((d) => d.id === n.id)) return false;
        const next = [n, ...state.dmNotifications]
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, DM_NOTIFICATION_CAP);
        set({ dmNotifications: next });
        return next.some((d) => d.id === n.id);
      },

      fillDmPreview: (id, preview) => {
        const cards = get().dmNotifications;
        const card = cards.find((d) => d.id === id);
        if (!card) return false;
        if (card.preview !== preview) {
          set({ dmNotifications: cards.map((d) => (d.id === id ? { ...d, preview } : d)) });
        }
        return true;
      },

      markMentionSeen: (relay, id) => {
        const state = get();
        const list = state.mentionsByRelay[relay];
        if (!list?.some((m) => m.id === id && !m.seen)) return;
        set({
          mentionsByRelay: {
            ...state.mentionsByRelay,
            [relay]: list.map((m) => (m.id === id ? { ...m, seen: true } : m)),
          },
        });
      },

      markChannelMentionsSeen: (relay, channelId) => {
        const state = get();
        const list = state.mentionsByRelay[relay];
        if (!list?.some((m) => m.channelId === channelId && !m.seen)) return;
        set({
          mentionsByRelay: {
            ...state.mentionsByRelay,
            [relay]: list.map((m) => (m.channelId === channelId && !m.seen ? { ...m, seen: true } : m)),
          },
        });
      },

      markMentionsSeen: (relay, channel, ids) => {
        const state = get();
        const cards = state.mentionsByRelay[relay];
        const matches = (card: MentionNotification) => card.channelId === channel && !card.seen && ids.has(card.id);
        if (!cards?.some(matches)) return;
        set({ mentionsByRelay: { ...state.mentionsByRelay,
          [relay]: cards.map(card => matches(card) ? { ...card, seen: true } : card),
        } });
      },

      visitRail: (relay) => set((state) => ({
        railVisitedAt: { ...state.railVisitedAt, [relay]: Date.now() },
      })),
      markMentionsRead: (relay) => set((state) => ({
        mentionCursorByRelay: { ...state.mentionCursorByRelay, [relay]: Math.max(state.mentionCursorByRelay[relay] ?? 0, Date.now()) },
      })),

      clearMentions: (relay) => set((state) => {
        const mentionsByRelay = { ...state.mentionsByRelay };
        const seen: Record<string, Record<string, number>> = {};
        for (const card of mentionsByRelay[relay] ?? []) {
          const key = relayChannelKey(relay, card.channelId);
          (seen[key] ??= {})[card.id] = card.createdAt;
        }
        useReadStateStore.getState().applyRemoteState({ channelReads: seen });
        delete mentionsByRelay[relay];
        return {
          mentionsByRelay,
          mentionCursorByRelay: { ...state.mentionCursorByRelay, [relay]: Math.max(state.mentionCursorByRelay[relay] ?? 0, Date.now()) },
        };
      }),

      clearDmNotifications: () => {
        useReadStateStore.getState().advanceInboxRead();
        set({ dmNotifications: [] });
      },

      // Zustand persist writes even when an updater returns the old state.
      // An unchanged cursor from IndexedDB must not replace another tab's cards.
      applyRemoteMentionCursor: (relay, tsMs) => {
        const cursors = get().mentionCursorByRelay;
        if (tsMs > (cursors[relay] ?? 0)) set({ mentionCursorByRelay: { ...cursors, [relay]: tsMs } });
      },

      reset: () => set({ ...NOTIFICATIONS_INITIAL }),
    }),
    {
      name: 'obelisk-notifications',
      storage: createJSONStorage(() => quotaSafeLocalStorage),
      partialize: (state): NotificationsPersisted => ({
        mentionsByRelay: Object.fromEntries(Object.entries(state.mentionsByRelay).flatMap(([relay, cards]) => {
          const permanent = cards.filter(card => card.expiresAt === undefined);
          return permanent.length ? [[relay, permanent]] : [];
        })),
        mentionCursorByRelay: state.mentionCursorByRelay,
        railVisitedAt: state.railVisitedAt,
        // A DM card is saved without its preview: DM text is only ever on
        // disk inside the encrypted DM store (docs/features/direct-messages.md).
        dmNotifications: state.dmNotifications.map(({ id, senderPubkey, createdAt }) => ({ id, senderPubkey, createdAt })),
      }),
      ...versionedPersist<NotificationsStore, NotificationsPersisted>({
        version: NOTIFICATIONS_STORE_VERSION,
        upgrades: NOTIFICATIONS_UPGRADES,
        sanitize: sanitizeNotificationsPersisted,
      }),
    },
  ),
);

/**
 * Multi-account isolation: swaps the persist key to
 * `obelisk-notifications:{pubkey}`. Without this, account B on the same
 * browser would inherit account A's mention cards.
 */
export const ensureNotificationsStoreForAccount = createEnsureForAccount(
  'obelisk-notifications',
  useNotificationsStore,
);

// -- read predicates ----------------------------------------------------

/**
 * A mention is read once the user has actually seen it (`seen`, set by
 * `useMentionSeen` when the message was on screen) or dismissed the bell
 * for its relay (the relay mention cursor). Reading *around* it (the
 * channel cursor advancing because the channel opened at the bottom) does
 * not count.
 */
export function isMentionRead(m: MentionNotification, relayCursor: number): boolean {
  return m.seen === true || m.createdAt <= relayCursor;
}

export function isDmNotificationRead(d: DmNotification, cursor: number, peerCursor = 0): boolean {
  return d.createdAt <= Math.max(cursor, peerCursor);
}

// -- non-reactive selectors (for use outside React) ---------------------

export function getUnreadMentionCount(relay: string | null | undefined): number {
  if (!relay) return 0;
  const { mentionsByRelay, mentionCursorByRelay } = useNotificationsStore.getState();
  const list = mentionsByRelay[relay];
  if (!list || list.length === 0) return 0;
  const cursor = mentionCursorByRelay[relay] ?? 0;
  let n = 0;
  for (const m of list) {
    if (!isMentionRead(m, cursor)) n++;
  }
  return n;
}

export function getUnreadDmNotificationCount(): number {
  const { dmNotifications } = useNotificationsStore.getState();
  const { inboxLastReadAt: cursor, dmCursors } = useReadStateStore.getState();
  let n = 0;
  for (const d of dmNotifications) {
    if (!isDmNotificationRead(d, cursor, dmCursors[d.senderPubkey])) n++;
  }
  return n;
}
