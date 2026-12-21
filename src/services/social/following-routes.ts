import type { Event as NostrEvent } from 'nostr-tools';
import { KIND_RELAY_LIST } from '@/constants/nostr/nip-kinds';
import { AUTHORS_PER_FILTER } from '@/constants/social/feed';
import { chunkItems } from '@/utils/common/arrays';
import { publicRoutes } from '@/utils/social/activity';
import { socialRelayKey } from '@/utils/social/relays';
import { registerRuntimeCache } from '@/services/local-data/runtime-caches';
import { querySocial } from './pool';

type Route = { expires: number; outboxes: string[]; inboxes: string[] };
const cache = new Map<string, Route>();
let generation = 0;

registerRuntimeCache({
  id: 'social-following-relays', category: 'profiles', scope: 'account', sensitive: true,
  inspect: () => ({ entries: cache.size }),
  invalidate: () => { generation++; cache.clear(); },
});

/** One bounded NIP-65 query for cold authors. Unresolved authors retain the
 * configured relay set. Identical batches share one multi-relay subscription. */
async function discover(authors: readonly string[], relays: readonly string[], signal: AbortSignal) {
  signal.throwIfAborted();
  const token = generation;
  const namespace = socialRelayKey(relays);
  const keys = [...new Set(authors)];
  const current = Date.now();
  const key = (pk: string) => `${namespace}:${pk}`;
  const cold = keys.filter(pk => (cache.get(key(pk))?.expires ?? 0) <= current).slice(0, 500);
  if (cold.length && relays.length > 1) {
    const filters = chunkItems(cold, AUTHORS_PER_FILTER).map(chunk => ({ kinds: [KIND_RELAY_LIST], authors: chunk, limit: chunk.length }));
    const events = await querySocial(filters, { relays, timeoutMs: 1800, read: { signal } }).catch(() => []);
    signal.throwIfAborted();
    if (token !== generation) throw new DOMException('Account changed', 'AbortError');
    const lists = new Map<string, NostrEvent[]>();
    for (const event of events) {
      if (event.kind !== KIND_RELAY_LIST || event.created_at > current / 1000 + 60 || event.tags.some(t => t[0] === 'h')) continue;
      const batch = lists.get(event.pubkey) ?? [];
      batch.push(event);
      lists.set(event.pubkey, batch);
    }
    for (const pk of cold) {
      const records = lists.get(pk) ?? [];
      cache.delete(key(pk));
      cache.set(key(pk), {
        outboxes: publicRoutes(pk, relays, records, 'write'), inboxes: publicRoutes(pk, relays, records, 'read'),
        expires: current + (records.length ? 900000 : 60000),
      });
    }
    while (cache.size > 2000) cache.delete(cache.keys().next().value!);
  }
  return (pk: string) => {
    const entry = cache.get(key(pk));
    return entry && entry.expires > current ? entry : undefined;
  };
}

/** Public writes only. A missing list retains the configured destinations. */
export async function publicationRoutes(owner: string, tags: string[][], relays: readonly string[]) {
  const recipients = new Set<string>();
  for (const [name, value] of tags) {
    if (name === 'p' && value !== owner && /^[0-9a-f]{64}$/.test(value)) recipients.add(value);
    if (recipients.size > 32) return [...relays];
  }
  const route = await discover([owner, ...recipients], relays, new AbortController().signal);
  const targets = new Set(route(owner)?.outboxes ?? relays);
  for (const pk of recipients) for (const relay of route(pk)?.inboxes ?? relays) targets.add(relay);
  return relays.filter(url => targets.has(url));
}

export async function followingRoutes(authors: readonly string[], relays: readonly string[], signal: AbortSignal) {
  const keys = [...new Set(authors)];
  const route = await discover(keys, relays, signal);
  const groups = new Map<string, { authors: string[]; relays: string[] }>();
  for (const relay of relays) {
    const batch = keys.filter(pk => route(pk)?.outboxes.includes(relay) ?? true);
    if (!batch.length) continue;
    const id = batch.join(',');
    const group = groups.get(id) ?? { authors: batch, relays: [] };
    group.relays.push(relay);
    groups.set(id, group);
  }
  return [...groups.values()];
}
