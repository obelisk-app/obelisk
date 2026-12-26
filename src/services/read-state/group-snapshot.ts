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

interface Slot { d: string; created: number; value: GroupReads }

/** A single transaction across tabs. A newer reservation always includes the
 * preceding reservation, even if their signer requests complete in reverse. */
export async function reserveReadSlot(owner: string, value: GroupReads, heads: ReadonlyMap<string, number>): Promise<Slot> {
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
        const created = Math.max(now, (prior?.created ?? 0) + 1, (heads.get(d) ?? 0) + 1);
        if (!d.startsWith(READ_SLOT) || !/^[a-f0-9]{32}$/.test(d.slice(READ_SLOT.length))
          || !Number.isSafeInteger(created) || created > now + 60 || (prior && !previous)) { tx.abort(); return; }
        slot = { d, created, value: joinReads(previous ?? undefined, value) };
        store.put(slot, key);
      };
      tx.oncomplete = () => resolve(slot);
      tx.onabort = () => reject(tx.error ?? new Error('Read slot unavailable'));
    });
  } finally { db.close(); }
}
