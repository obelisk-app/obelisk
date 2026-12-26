import { getBridgeImpl } from '@/services/nostr-bridge';
import { channelPrefKey, useChannelPrefsStore } from '@/store/chat/channel-prefs';
/**
 * Encrypted multi-device read-state sync. Two scopes, two transports.
 *
 *   - **Groups state** (per relay): a replaceable `kind:30078` addressed by
 *     `d` tag, NIP-44 encrypted to self. Published to the SINGLE relay whose
 *     groups it tracks. The relay keeps one event per (pubkey, kind, d), so
 *     cursor advances replace rather than accumulate.
 *   - **DM state** (account-global): NIP-59 gift wrap. Published to the union
 *     of read+write relays from the user's NIP-65 (kind 10002) list. DM
 *     cursors plus `inboxLastReadAt` ride together so the bell badge syncs
 *     across devices.
 *
 * Why the split: the wrap conceals that a user runs this app on a given relay.
 * That is worth paying for on third-party NIP-65 relays. It is worth almost
 * nothing on the groups relay, which already authenticates the user over
 * NIP-42 and already publishes their membership as `kind:39002`, while the
 * cost, an unbounded event per cursor advance, is charged in full. See
 * docs/architecture/read-state.md.
 *
 * Two traps, both hit in production:
 *
 *   1. A gift wrap must be published through `publishSignedEvent`.
 *      `publishEvent` re-signs its template, which swaps the throwaway wrap
 *      author for the user's own key and leaves the payload undecryptable,
 *      because the reader derives the conversation key from the wrap's pubkey.
 *   2. Gift wraps can never be deleted by their author. `wrapForSelf`
 *      generates the signing key inside the function and discards it, and
 *      NIP-09 requires a deletion be signed by the same pubkey. Nobody can
 *      issue a kind-5 for one. Do not propose it; bound the lifetime with
 *      NIP-40 or use a replaceable event.
 *
 * Both transports batch by DEBOUNCE_MS and merge newest-wins on read; the
 * store merge is monotonic, so an out-of-order arrival cannot roll a cursor
 * backwards.
 *
 * This file holds the two scopes. The shared constants, payload shapes and
 * parsers live in `sync-options.ts`, the read half in `sync-ingest.ts` and
 * the batched write half in `sync-publish.ts`.
 */
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import { useReadStateStore, type RemoteReadState } from '@/store/read-state';
import { useNotificationsStore } from '@/store/notifications';
import {
  findInnerDTag,
  parsePayload,
  type DmsPayload,
  type GroupsPayload,
  type SyncOptions,
  syncScopeKey,
} from './sync-options';
import { D_TAG_DMS, D_TAG_GROUPS, DEBOUNCE_MS, SCHEMA_VERSION } from '@/constants/read-state/sync-options';
import { subscribeAndIngest } from './sync-ingest';
import { watchAndPublish } from './sync-publish';

export { D_TAG_DMS, D_TAG_GROUPS, READ_STATE_WATCHDOG_MS } from '@/constants/read-state/sync-options';

/**
 * Start syncing groups-scope state with one relay. Returns a cleanup
 * function that stops the subscription and cancels any pending publish.
 *
 * An explicit list restricts this scope to that snapshot. Otherwise keep
 * the subscription as the bridge discovers channels on the active relay.
 */
export function startGroupsRelaySync(
  relayUrl: string,
  groupIdsForRelay?: ReadonlyArray<string>,
  readOnly?: { ready: () => void; decrypt: (content: string) => Promise<string> },
): () => void {
  let ids = new Set(groupIdsForRelay);
  // A whole-second V1 bottom came from a message. The old event omitted
  // same-second ID exceptions, so only the preceding seconds are certain.
  const legacyCursor = (ms: number) => ms > 0 && ms % 1000 === 0 ? ms - 1 : ms;
  const opts: SyncOptions = {
    relays: [relayUrl],
    dTag: D_TAG_GROUPS,
    cacheNamespace: relayUrl,
    ledgerScope: 'readstate:groups',
    transport: 'replaceable',
    // Migration window: clients that published wraps before this release still
    // have their cursors there. Drop once the fleet has turned over.
    alsoReadLegacyWraps: !readOnly,
  };

  // A previous relay acknowledgement carries the relay identity that
  // bare legacy cursor keys lack. Recover the proven value for this relay.
  const impl = getBridgeImpl();
  const owner = impl?.getNipSigner('background')?.pubkey;
  const recover = (added: string[]) => {
    if (!owner || !added.length) return;
    const state = useReadStateStore.getState();
    const acknowledged = state.syncProgress[syncScopeKey(opts, owner)]?.acknowledged ?? {};
    const recovered = Object.fromEntries(added.flatMap((id) => {
      const revision = acknowledged[`follow:${id}`];
      if (revision) useChannelPrefsStore.getState().mergeFollow(relayUrl, id, revision);
      const cursor = acknowledged[`groups:${id}`];
      return Number.isSafeInteger(cursor) && cursor > 0 && cursor <= Date.now() + 60000 ? [[relayChannelKey(relayUrl, id), legacyCursor(cursor)]] : [];
    }));
    if (Object.keys(recovered).length) state.applyRemoteState({ groupCursors: recovered });
  };
  recover([...ids]);

  const apply = (payload: GroupsPayload) => {
    for (const [id, revision] of Object.entries(payload.follows ?? {})) {
      if (ids.has(id)) useChannelPrefsStore.getState().mergeFollow(relayUrl, id, revision);
    }
    const groupCursors: Record<string, number> = {};
    for (const [gid, entry] of Object.entries(payload.groups ?? {})) {
      if (!ids.has(gid)) continue;
      if (typeof entry?.lastReadAt === 'number' && Number.isSafeInteger(entry.lastReadAt) && entry.lastReadAt <= Date.now() + 60000) {
        groupCursors[relayChannelKey(relayUrl, gid)] = legacyCursor(entry.lastReadAt);
      }
    }
    if (Object.keys(groupCursors).length > 0) {
      useReadStateStore.getState().applyRemoteState({ groupCursors });
    }
    // Mention cursor converges across devices under the same max() rule as
    // the group cursors: dismiss the bell on desktop, it's dismissed on
    // the phone. Absent on wraps written by older clients.
    if (typeof payload.mentionsReadAt === 'number' && Number.isSafeInteger(payload.mentionsReadAt) && payload.mentionsReadAt <= Date.now() + 60000) {
      useNotificationsStore
        .getState()
        .applyRemoteMentionCursor(relayUrl, payload.mentionsReadAt);
    }
  };

  const fingerprintCursors = (cursors: Record<string, number>): string => {
    const parts: string[] = [];
    for (const gid of ids) {
      const v = cursors[relayChannelKey(relayUrl, gid)];
      if (typeof v === 'number') parts.push(`${gid}:${v}`);
    }
    parts.sort();
    return parts.join('|');
  };

  const mentionCursor = (): number =>
    useNotificationsStore.getState().mentionCursorByRelay[relayUrl] ?? 0;

  const followSnapshot = () => {
    const prefs = useChannelPrefsStore.getState().prefs;
    const follows: Record<string, number> = {};
    for (const id of ids) {
      const pref = prefs[channelPrefKey(relayUrl, id)];
      if (pref?.followRevision) follows[id] = pref.followRevision;
      else if (pref?.followed) follows[id] = 1;
    }
    return follows;
  };

  const startPublish = () => watchAndPublish(
    opts,
    () =>
      `m:${mentionCursor()}|`
      + fingerprintCursors(useReadStateStore.getState().groupCursors)
      + JSON.stringify(followSnapshot()),
    (): GroupsPayload | null => {
      const cursors = useReadStateStore.getState().groupCursors;
      const groups: Record<string, { lastReadAt: number }> = {};
      let any = false;
      for (const gid of ids) {
        const v = cursors[relayChannelKey(relayUrl, gid)];
        if (typeof v === 'number' && v > 0) {
          groups[gid] = { lastReadAt: legacyCursor(v) };
          any = true;
        }
      }
      const mentionsReadAt = mentionCursor();
      const follows = followSnapshot();
      const hasFollows = Object.keys(follows).length > 0;
      if (!any && mentionsReadAt <= 0 && !hasFollows) return null;
      return { v: 1, groups, ...(mentionsReadAt > 0 && { mentionsReadAt }), ...(hasFollows && { follows }) };
    },
  );

  let unsubPublish: (() => void) | undefined;
  const assertSession = impl?.captureSessionGuard?.();
  const unsubGroups = groupIdsForRelay ? undefined : impl?.subscribeGroups(groups => {
    try { assertSession?.(); } catch { return; }
    if (getBridgeImpl() !== impl || impl.getNipSigner('background')?.pubkey !== owner
      || normalizeRelayUrl(impl.currentRelayUrl.get()) !== normalizeRelayUrl(relayUrl)) return;
    const next = new Set(groups.map(g => g.id));
    const added = [...next].filter(id => !ids.has(id));
    if (!added.length && ids.size === next.size) return;
    ids = next;
    recover(added);
    if (unsubPublish) { unsubPublish(); unsubPublish = startPublish(); }
  });
  const unsubIngest = subscribeAndIngest(opts, apply, () => {
    if (readOnly) return readOnly.ready();
    unsubPublish ??= startPublish();
  }, readOnly?.decrypt);
  return () => {
    unsubGroups?.();
    unsubIngest();
    unsubPublish?.();
  };
}

/**
 * Start syncing DM-scope state to the user's NIP-65 relays. Inboxes
 * `inboxLastReadAt` rides along here.
 */
export function startDMRelaySync(relays: ReadonlyArray<string>): () => void {
  if (relays.length === 0) return () => {};
  const opts: SyncOptions = {
    relays,
    dTag: D_TAG_DMS,
    cacheNamespace: 'dm',
    ledgerScope: 'readstate:dms',
    // Stays gift-wrapped: this publishes to the user's NIP-65 third-party
    // relays, where not announcing app usage is worth the accumulation.
    transport: 'giftwrap',
  };

  const apply = (payload: DmsPayload) => {
    const dmCursors: Record<string, number> = {};
    for (const [peer, entry] of Object.entries(payload.dms ?? {})) {
      if (typeof entry?.lastReadAt === 'number' && Number.isFinite(entry.lastReadAt)) {
        dmCursors[peer] = entry.lastReadAt;
      }
    }
    useReadStateStore.getState().applyRemoteState({
      dmCursors,
      inboxLastReadAt: Number.isFinite(payload.inboxLastReadAt) ? payload.inboxLastReadAt : undefined,
    });
  };

  const unsubIngest = subscribeAndIngest(opts, apply);

  const fingerprintDms = (
    cursors: Record<string, number>,
    inboxAt: number,
  ): string => {
    const parts: string[] = [];
    for (const [peer, v] of Object.entries(cursors)) {
      parts.push(`${peer}:${v}`);
    }
    parts.sort();
    return `inbox:${inboxAt}|${parts.join('|')}`;
  };

  const unsubPublish = watchAndPublish(
    opts,
    () => {
      const s = useReadStateStore.getState();
      return fingerprintDms(s.dmCursors, s.inboxLastReadAt);
    },
    (): DmsPayload | null => {
      const s = useReadStateStore.getState();
      const dms: Record<string, { lastReadAt: number }> = {};
      let any = false;
      for (const [peer, v] of Object.entries(s.dmCursors)) {
        if (typeof v === 'number' && v > 0) {
          dms[peer] = { lastReadAt: v };
          any = true;
        }
      }
      if (!any && s.inboxLastReadAt === 0) return null;
      return { v: 1, dms, inboxLastReadAt: s.inboxLastReadAt };
    },
  );

  return () => {
    unsubIngest();
    unsubPublish();
  };
}

/** Internal export for tests. */
export const __INTERNAL = {
  parsePayload,
  findInnerDTag,
  DEBOUNCE_MS,
  SCHEMA_VERSION,
};

// Part of the public surface the store action accepts, referenced from
// docs/architecture/read-state.md as the apply shape.
export type { RemoteReadState };
