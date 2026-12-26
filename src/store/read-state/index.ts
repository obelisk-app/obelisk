import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { quotaSafeLocalStorage } from '@/services/common/quota-safe-storage';
import { mergeReactionHistory, type ReactionHistory } from '@/schemas/read-state/reaction-history';
import { mergeChannelReads, type ChannelPings, type ChannelReads, type ChannelSeen } from '@/utils/chat/channel/channel-reads';
import { createEnsureForAccount } from '../common/multi-account';
import { asRecord, finiteOrUndefined, recordOf, stringArray, versionedPersist } from '../common/persist-version';

interface SyncProgress {
  acknowledged: Record<string, number>;
  retryAt: number;
  failures: number;
}

interface ReadStatePersisted {
  /** Absent means on. A paused external signer waits for a manual retry.
   * This setting is local to this account and relay; never import it from Nostr. */
  groupSync?: Record<string, 0 | 1 | 'paused'>;
  /** Account-scoped sync checkpoints; cursors remain the durable pending payload. */
  syncProgress: Record<string, SyncProgress>;
  /** Per-peer DM read cursor in unix milliseconds. Monotonic: only advances. */
  dmCursors: Record<string, number>;
  /** Per-channel read cursor in unix milliseconds. Monotonic. */
  groupCursors: Record<string, number>;
  channelReads: ChannelReads;
  channelPings?: ChannelPings;
  reactionHistory?: ReactionHistory;
  /** Explicit channel dismissals also cover late cards. An automatic bottom read never does. */
  channelMarkedAt: Record<string, number>;
  /**
   * Read cursor for the **DM notification stream** (unix ms). A DM card
   * older than this is read.
   *
   * Group mentions have their own per-relay cursor in
   * `useNotificationsStore.mentionCursorByRelay` and are deliberately NOT
   * governed by this value: reading DMs must not silence channel pings.
   *
   * The name is kept (rather than `dmNotificationLastReadAt`) because it
   * is the wire field in the NIP-59 DM-scope payload; renaming it would
   * desync every already-published gift wrap.
   */
  inboxLastReadAt: number;
}

/**
 * Snapshot delivered by the relay-sync engine after unwrapping a
 * NIP-59 gift-wrapped state event. All fields are optional so a single
 * remote state event can carry just the parts that scope demands:
 * per-relay events carry only `groupCursors`; DM events carry
 * `dmCursors` + `inboxLastReadAt`.
 *
 * The merge is monotonic: each cursor takes `max(local, remote)`,
 * making the entire state a CRDT under cursor-wise max: devices
 * converge regardless of arrival order.
 */
export interface RemoteReadState {
  /** Exact channel receipts from this account's local or encrypted state. */
  readonly channelReads?: ChannelReads;
  readonly channelPings?: ChannelPings;
  readonly reactionHistory?: ReactionHistory;
  readonly channelMarkedAt?: Readonly<Record<string, number>>;
  readonly dmCursors?: Readonly<Record<string, number>>;
  readonly groupCursors?: Readonly<Record<string, number>>;
  readonly inboxLastReadAt?: number;
}

interface ReadStateActions {
  setGroupSync: (relay: string, enabled: boolean | 'paused') => void;
  acknowledgeSync: (scope: string, cursors: Record<string, number>) => void;
  replaceSyncAcknowledgement: (scope: string, cursors: Record<string, number>) => void;
  scheduleSync: (scope: string, retryAt: number, failures: number) => void;
  /** Advance the DM cursor for `peer` to `tsMs`. No-op if `tsMs` <= existing. */
  setDmCursor: (peer: string, tsMs: number) => void;
  /** Advance the channel cursor. No-op if `tsMs` <= existing. */
  setGroupCursor: (groupId: string, tsMs: number) => void;
  readChannelRows: (groupId: string, seen: ChannelSeen, through: number, pings?: readonly string[]) => void;
  /** Mark the DM notification stream as read at `Date.now()`. */
  advanceInboxRead: () => void;
  /**
   * Mark everything as read at `Date.now()`: inbox cursor + every DM peer
   * cursor + every channel cursor in the supplied lists. The lists come from
   * the bridge (currently-loaded `dmsByPeer` keys + `messagesByGroup` keys)
   * so the store stays bridge-agnostic. Used by the "Mark all read" buttons
   * in the inbox / bell drawer; users expect it to clear the tab-title
   * `(N)` badge, which sums DM+channel unreads.
   */
  markAllAsRead: (peers: ReadonlyArray<string>, groupIds: ReadonlyArray<string>, includeInbox?: boolean) => void;
  /**
   * Merge a remote state snapshot (from a NIP-59 state event) into the
   * local store. Each cursor advances to `max(local, remote)`; smaller
   * values are dropped. Atomic: a single Zustand state update so
   * subscribers re-render once.
   */
  applyRemoteState: (remote: RemoteReadState) => void;
  /** Wipe everything. Called from the logout chain. */
  reset: () => void;
}

export type ReadStateStore = ReadStatePersisted & ReadStateActions;

export const READ_STATE_INITIAL: ReadStatePersisted = {
  groupSync: undefined,
  syncProgress: {},
  dmCursors: {},
  groupCursors: {},
  channelReads: {},
  channelPings: undefined,
  reactionHistory: undefined,
  channelMarkedAt: {},
  inboxLastReadAt: 0,
};

/** Version 4 adds optional retention hints for witnessed mentions. */
export const READ_STATE_STORE_VERSION = 4;

/** Cursors that are not finite numbers are dropped; a missing one reads as "never read". */
export function sanitizeReadStatePersisted(raw: Record<string, unknown>): ReadStatePersisted {
  return {
    groupSync: raw.groupSync ? recordOf(raw.groupSync, value => value === 1 || value === 'paused' ? value : 0) : undefined,
    syncProgress: recordOf(raw.syncProgress, (value) => {
      const entry = asRecord(value);
      return {
        acknowledged: recordOf(entry.acknowledged, finiteOrUndefined),
        retryAt: Math.max(0, finiteOrUndefined(entry.retryAt) ?? 0),
        failures: Math.max(0, Math.min(10, finiteOrUndefined(entry.failures) ?? 0)),
      };
    }),
    dmCursors: recordOf(raw.dmCursors, finiteOrUndefined),
    groupCursors: recordOf(raw.groupCursors, finiteOrUndefined),
    reactionHistory: mergeReactionHistory(undefined, raw.reactionHistory, Math.floor(Date.now() / 1000)),
    ...mergeChannelReads({}, {
      channelReads: recordOf(raw.channelReads, value => recordOf(value, finiteOrUndefined)),
      channelPings: recordOf(raw.channelPings, stringArray),
    }),
    channelMarkedAt: recordOf(raw.channelMarkedAt, finiteOrUndefined),
    inboxLastReadAt: finiteOrUndefined(raw.inboxLastReadAt) ?? 0,
  };
}

export const useReadStateStore = create<ReadStateStore>()(
  persist(
    (set) => ({
      ...READ_STATE_INITIAL,
      setGroupSync: (relay, enabled) => set(state => ({
        groupSync: { ...state.groupSync, [relay]: enabled === 'paused' ? 'paused' : enabled ? 1 : 0 },
      })),

      acknowledgeSync: (scope, cursors) => set((state) => {
        const prev = state.syncProgress[scope] ?? { acknowledged: {}, retryAt: 0, failures: 0 };
        const acknowledged = { ...prev.acknowledged };
        let changed = false;
        for (const [key, value] of Object.entries(cursors)) {
          if (value > (acknowledged[key] ?? 0)) { acknowledged[key] = value; changed = true; }
        }
        return changed ? { syncProgress: { ...state.syncProgress, [scope]: { ...prev, acknowledged } } } : state;
      }),
      replaceSyncAcknowledgement: (scope, acknowledged) => set((state) => ({
        syncProgress: { ...state.syncProgress, [scope]: {
          retryAt: state.syncProgress[scope]?.retryAt ?? 0,
          failures: state.syncProgress[scope]?.failures ?? 0,
          acknowledged,
        } },
      })),
      scheduleSync: (scope, retryAt, failures) => set((state) => ({
        syncProgress: { ...state.syncProgress, [scope]: {
          acknowledged: state.syncProgress[scope]?.acknowledged ?? {}, retryAt, failures,
        } },
      })),

      setDmCursor: (peer, tsMs) => set((state) => {
        const prev = state.dmCursors[peer] ?? 0;
        if (tsMs <= prev) return state;
        return { dmCursors: { ...state.dmCursors, [peer]: tsMs } };
      }),

      setGroupCursor: (groupId, tsMs) => set((state) => {
        const prev = state.groupCursors[groupId] ?? 0;
        if (tsMs <= prev) return state;
        return { groupCursors: { ...state.groupCursors, [groupId]: tsMs } };
      }),

      readChannelRows: (key, seen, through, pings) => set(state => {
        const cursor = state.groupCursors[key] ?? 0;
        const groupCursors = through > cursor ? { ...state.groupCursors, [key]: through } : state.groupCursors;
        const { channelReads, channelPings } = mergeChannelReads(state, { channelReads: { [key]: seen }, channelPings: pings && { [key]: pings } });
        if (groupCursors === state.groupCursors && channelReads === state.channelReads) return state;
        return { groupCursors, channelReads, channelPings };
      }),

      advanceInboxRead: () => set((s) => ({ inboxLastReadAt: Math.max(s.inboxLastReadAt, Date.now()) })),

      markAllAsRead: (peers, groupIds, includeInbox = true) => set((state) => {
        const now = Date.now();
        const dmCursors = { ...state.dmCursors };
        let dmTouched = false;
        for (const peer of peers) {
          if ((dmCursors[peer] ?? 0) < now) {
            dmCursors[peer] = now;
            dmTouched = true;
          }
        }
        const groupCursors = { ...state.groupCursors };
        const channelMarkedAt = { ...state.channelMarkedAt };
        let gTouched = false;
        for (const gid of groupIds) {
          channelMarkedAt[gid] = Math.max(channelMarkedAt[gid] ?? 0, now);
          if ((groupCursors[gid] ?? 0) < now) {
            groupCursors[gid] = now;
            gTouched = true;
          }
        }
        return {
          ...(dmTouched ? { dmCursors } : {}),
          ...(gTouched ? { groupCursors } : {}),
          ...(groupIds.length && { channelMarkedAt }),
          ...(includeInbox && { inboxLastReadAt: Math.max(state.inboxLastReadAt, now) }),
        };
      }),

      applyRemoteState: (remote) => set((state) => {
        const next: Partial<ReadStatePersisted> = {};
        if (remote.reactionHistory) {
          const history = mergeReactionHistory(state.reactionHistory, remote.reactionHistory, Math.floor(Date.now() / 1000));
          if (history !== state.reactionHistory) next.reactionHistory = history;
        }
        if (remote.dmCursors) {
          let touched = false;
          const merged: Record<string, number> = { ...state.dmCursors };
          for (const [peer, ts] of Object.entries(remote.dmCursors)) {
            const prev = merged[peer] ?? 0;
            if (ts > prev) {
              merged[peer] = ts;
              touched = true;
            }
          }
          if (touched) next.dmCursors = merged;
        }
        if (remote.groupCursors) {
          let touched = false;
          const merged: Record<string, number> = { ...state.groupCursors };
          for (const [gid, ts] of Object.entries(remote.groupCursors)) {
            const prev = merged[gid] ?? 0;
            if (ts > prev) {
              merged[gid] = ts;
              touched = true;
            }
          }
          if (touched) next.groupCursors = merged;
        }
        if (remote.channelReads) {
          const merged = mergeChannelReads(state, remote);
          if (merged.channelReads !== state.channelReads) Object.assign(next, merged);
        }
        if (remote.channelMarkedAt) {
          const advanced = Object.entries(remote.channelMarkedAt).filter(([key, at]) => at > (state.channelMarkedAt[key] ?? 0));
          if (advanced.length) next.channelMarkedAt = { ...state.channelMarkedAt, ...Object.fromEntries(advanced) };
        }
        if (
          typeof remote.inboxLastReadAt === 'number' &&
          remote.inboxLastReadAt > state.inboxLastReadAt
        ) {
          next.inboxLastReadAt = remote.inboxLastReadAt;
        }
        return Object.keys(next).length > 0 ? next : state;
      }),

      reset: () => set({ ...READ_STATE_INITIAL }),
    }),
    {
      name: 'obelisk-read-state',
      storage: createJSONStorage(() => quotaSafeLocalStorage),
      partialize: (state): ReadStatePersisted => ({
        groupSync: state.groupSync,
        syncProgress: state.syncProgress,
        dmCursors: state.dmCursors,
        groupCursors: state.groupCursors,
        channelReads: state.channelReads,
        channelPings: state.channelPings,
        reactionHistory: state.reactionHistory,
        channelMarkedAt: state.channelMarkedAt,
        inboxLastReadAt: state.inboxLastReadAt,
      }),
      ...versionedPersist<ReadStateStore, ReadStatePersisted>({
        version: READ_STATE_STORE_VERSION,
        sanitize: sanitizeReadStatePersisted,
      }),
    },
  ),
);

/**
 * Multi-account isolation: swaps the persist key to `obelisk-read-state:{pubkey}`
 * so cursors don't leak across logins on the same device. Idempotent.
 */
export const ensureReadStateStoreForAccount = createEnsureForAccount(
  'obelisk-read-state',
  useReadStateStore,
);
