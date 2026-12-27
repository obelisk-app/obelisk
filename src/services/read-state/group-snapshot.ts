import { READ_SLOT } from '@/constants/read-state/group-reads';
import { openCursorDatabase } from './local-cursors';
import { joinReads, parseGroupReads, pingReadIds, type GroupReads } from '@/schemas/read-state/group-reads';
import { useNotificationsStore } from '@/store/notifications';
import { useReadStateStore } from '@/store/read-state';
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';

export function localGroupReads(relay: string, group: string, now: number): GroupReads | null {
  const key = relayChannelKey(relay, group);
  const state = useReadStateStore.getState();
  const cursor = state.groupCursors[key] ?? 0;
  const explicit = state.channelMarkedAt[key] ?? 0;
  const rows = state.channelReads[key] ?? {};
  const seen: Record<string, number> = {};
  const add = (id: string, at: number) => {
    if (/^[0-9a-f]{64}$/.test(id) && at > 0 && at <= (now + 60) * 1000) seen[id] = Math.floor(at / 1000);
  };
  for (const [id, at] of Object.entries(rows)) add(id, at);
  const pings = [...(state.channelPings?.[key] ?? [])];
  const notifications = useNotificationsStore.getState();
  for (const card of notifications.mentionsByRelay[relay] ?? []) {
    if (card.channelId !== group) continue;
    if (card.seen || card.createdAt <= (notifications.mentionCursorByRelay[relay] ?? 0)) add(card.id, card.createdAt);
    if (Object.hasOwn(seen, card.id)) pings.push(card.id);
  }
  const inclusive = (ms: number) => ms > 0 && ms <= (now + 60) * 1000 ? Math.floor(ms / 1000) + 1 : 0;
  const marked = inclusive(explicit);
  const bottom = cursor > 0 && cursor <= (now + 60) * 1000 ? Math.ceil(cursor / 1000) : 0;
  const before = Math.max(marked, bottom);
  const recent = state.reactionHistory?.[key];
  if (!before && !Object.keys(seen).length && !recent) return null;
  return joinReads(undefined, { v: 2, relay, group, marked, before, seen, recent }, pings);
}

export function applyGroupReads(value: GroupReads): void {
  const { relay, group, marked, before, seen } = value;
  const key = relayChannelKey(relay, group);
  // A legacy ID without its message time uses 1 ms (no Nostr second can equal it).
  const rows = Object.fromEntries(Object.entries(seen).map(([id, at]) => [id, at * 1000 || 1]));
  useReadStateStore.getState().applyRemoteState({
    groupCursors: { [key]: before * 1000 - 1 }, channelMarkedAt: { [key]: marked * 1000 - 1 }, channelReads: { [key]: rows },
    channelPings: { [key]: pingReadIds(value) },
    reactionHistory: value.recent && { [key]: value.recent },
  });
  const notifications = useNotificationsStore.getState();
  const ids = new Set((notifications.mentionsByRelay[relay] ?? []).filter(card => card.channelId === group
    && (card.createdAt < marked * 1000 || seen[card.id] === 0 || seen[card.id] * 1000 === card.createdAt)).map(card => card.id));
  if (ids.size) notifications.markMentionsSeen(relay, group, ids);
}

// Learning that an existing receipt belongs to a mention is not a new read.
function hasReadAdvance(known: GroupReads | undefined, merged: GroupReads): boolean {
  return !known || merged.before !== known.before || merged.marked !== known.marked
    || JSON.stringify(merged.recent) !== JSON.stringify(known.recent)
    || JSON.stringify(merged.seen) !== JSON.stringify(known.seen);
}

/** Consume priority entries only when the publisher holds the relay lock.
 * Fall back to scanning all known channels after the last urgent update. */
export function nextReadSnapshot(relay: string, ids: ReadonlySet<string>, priority: Set<string>,
  remote: ReadonlyMap<string, GroupReads>, now: number): GroupReads | undefined {
  for (const group of new Set([...priority, ...ids])) {
    priority.delete(group);
    if (!ids.has(group)) continue;
    const local = localGroupReads(relay, group, now);
    if (!local) continue;
    const known = remote.get(group);
    const merged = joinReads(known, local);
    if (hasReadAdvance(known, merged)) return merged;
  }
}

interface Slot { d: string; created: number; value: GroupReads; acknowledgedAt?: number }

/** A single transaction across tabs. A newer reservation always includes the
 * preceding reservation, even if their signer requests complete in reverse. */
export async function reserveReadSlot(owner: string, value: GroupReads, heads: ReadonlyMap<string, number>, subscribedAt = Infinity): Promise<Slot> {
  const db = await openCursorDatabase();
  const key = ['v2', owner, value.relay, value.group];
  try {
    return await new Promise<Slot>((resolve, reject) => {
      const tx = db.transaction('accounts', 'readwrite');
      const store = tx.objectStore('accounts');
      const request = store.get(key);
      let slot: Slot;
      request.onsuccess = () => {
        const now = Math.floor(Date.now() / 1000);
        const prior = request.result as Slot | undefined;
        const previous = prior && parseGroupReads(JSON.stringify(prior.value), value.relay, new Set([value.group]), now);
        const d = prior?.d ?? READ_SLOT + Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
        const head = heads.get(d) ?? 0;
        const created = Math.max(now, (prior?.created ?? 0) + 1, head + 1);
        if (!d.startsWith(READ_SLOT) || !/^[a-f0-9]{32}$/.test(d.slice(READ_SLOT.length))
          || !Number.isSafeInteger(created) || created > now + 60 || (prior && !previous)) { tx.abort(); return; }
        const merged = joinReads(previous ?? undefined, value);
        // Another live tab can get OK before our subscription receives the
        // event (some relays never echo it). A fresh subscription rechecks
        // the relay independently, including after a restore from backup.
        if (prior?.acknowledgedAt && prior.acknowledgedAt >= subscribedAt && prior.acknowledgedAt <= Date.now()
          && prior.created >= head && !hasReadAdvance(previous ?? undefined, merged)) {
          slot = prior;
          return;
        }
        slot = { d, created, value: merged };
        store.put(slot, key);
      };
      tx.oncomplete = () => resolve(slot);
      tx.onabort = () => reject(tx.error ?? new Error('Read slot unavailable'));
    });
  } finally { db.close(); }
}

/** Record OK for this reservation only. A late OK must never bless a newer write. */
export async function acknowledgeReadSlot(owner: string, slot: Slot): Promise<void> {
  const db = await openCursorDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('accounts', 'readwrite');
      const store = tx.objectStore('accounts');
      const key = ['v2', owner, slot.value.relay, slot.value.group];
      const request = store.get(key);
      request.onsuccess = () => {
        const current = request.result as Slot | undefined;
        if (current?.d === slot.d && current.created === slot.created) store.put({ ...current, acknowledgedAt: Date.now() }, key);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

/** Never keep another tab's signer waiting for an abandoned extension prompt. */
export async function withReadLock(owner: string, relay: string, signal: AbortSignal, publish: () => Promise<void>, retry: () => void) {
  if (!navigator.locks) return publish();
  const name = JSON.stringify(['obelisk-reads-v2', owner, relay]);
  await navigator.locks.request(name, { ifAvailable: true }, async lock => {
    if (signal.aborted) return;
    if (!lock) return retry();
    let release!: () => void;
    const stopped = new Promise<void>(resolve => { release = resolve; });
    signal.addEventListener('abort', release, { once: true });
    try { await Promise.race([publish(), stopped]); }
    finally { signal.removeEventListener('abort', release); }
  });
}
